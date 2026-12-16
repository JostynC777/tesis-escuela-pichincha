"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/lib/supabase";
import { translateSupabaseError } from "@/lib/errorMessages";
import {
  COTEJO_TO_MINEDUC,
  DEFAULT_INICIAL_AMBITOS,
  MINEDUC_CUALITATIVA_SCALE,
  sanitizeExcelSheetName,
  type CotejoValor,
} from "@/lib/inicialUtils";
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit2,
  FileSpreadsheet,
  FolderPlus,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
  AlertCircle,
} from "lucide-react";

interface EstudianteRow {
  id: string;
  cedula: string;
  nombres: string;
  apellidos: string;
  nombres_completos?: string;
}

interface DestrezaRow {
  id: string;
  curso_id: string;
  ambito: string;
  codigo_destreza: string;
  descripcion: string;
  orden?: number;
}

interface InicialDestrezasModuleProps {
  courseId: string;
  courseName: string;
  docenteId: string;
}

const PRESET_EXPERIENCIAS = [
  "ASÍ SOY YO",
  "MI FAMILIA Y COMUNIDAD",
  "NATURALEZA Y ENTORNO",
  "JUGANDO Y APRENDIENDO",
  "CUERPO SANO, MENTE SANA",
];

const SEMANAS_LIST = Array.from({ length: 14 }, (_, idx) => `Semana ${idx + 1}`);

export function InicialDestrezasModule({
  courseId,
  courseName,
  docenteId,
}: InicialDestrezasModuleProps) {
  const [activeTab, setActiveTab] = useState<"cotejo" | "cuadro">("cotejo");
  const [trimestre, setTrimestre] = useState<number>(1);
  const [experiencia, setExperiencia] = useState<string>("ASÍ SOY YO");
  const [semana, setSemana] = useState<string>("Semana 1");
  const [selectedAmbito, setSelectedAmbito] = useState<string>(
    DEFAULT_INICIAL_AMBITOS[0]
  );
  const [customAmbitos, setCustomAmbitos] = useState<string[]>([]);

  const [students, setStudents] = useState<EstudianteRow[]>([]);
  const [destrezas, setDestrezas] = useState<DestrezaRow[]>([]);

  const [cotejoMap, setCotejoMap] = useState<Record<string, CotejoValor>>({});
  const [cuadroMap, setCuadroMap] = useState<Record<string, string>>({});
  const [isEditingCotejo, setIsEditingCotejo] = useState<boolean>(true);
  const [isEditingCuadro, setIsEditingCuadro] = useState<boolean>(true);
  const [preserveManualOnSync, setPreserveManualOnSync] = useState<boolean>(true);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(
    null
  );

  const [showAddAmbitoModal, setShowAddAmbitoModal] = useState<boolean>(false);
  const [newAmbitoName, setNewAmbitoName] = useState<string>("");

  const [showDestrezaModal, setShowDestrezaModal] = useState<boolean>(false);
  const [editingDestreza, setEditingDestreza] = useState<DestrezaRow | null>(null);
  const [destrezaCodigo, setDestrezaCodigo] = useState<string>("");
  const [destrezaDesc, setDestrezaDesc] = useState<string>("");

  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importText, setImportText] = useState<string>("");

  const showToast = useCallback(
    (msg: string, type: "success" | "error" = "success") => {
      setToast({ msg, type });
      setTimeout(() => setToast(null), 4000);
    },
    []
  );

  const allAmbitos = useMemo(() => {
    const merged = new Set<string>([...DEFAULT_INICIAL_AMBITOS, ...customAmbitos]);
    destrezas.forEach((d) => {
      if (d.ambito) merged.add(d.ambito);
    });
    return Array.from(merged);
  }, [customAmbitos, destrezas]);

  useEffect(() => {
    if (allAmbitos.length > 0 && !allAmbitos.includes(selectedAmbito)) {
      setSelectedAmbito(allAmbitos[0]);
    }
  }, [allAmbitos, selectedAmbito]);

  const loadBaseData = useCallback(async () => {
    if (!courseId) return;
    setLoading(true);
    try {
      const [{ data: stData, error: stErr }, { data: desData, error: desErr }] =
        await Promise.all([
          supabase
            .from("estudiantes")
            .select("id, cedula, nombres, apellidos, nombres_completos")
            .eq("curso_id", courseId)
            .eq("activo", true)
            .order("apellidos"),
          (supabase as any)
            .from("inicial_destrezas")
            .select("*")
            .eq("curso_id", courseId)
            .order("orden", { ascending: true })
            .order("codigo_destreza", { ascending: true }),
        ]);

      if (stErr) throw stErr;
      if (desErr && !/does not exist|relation/i.test(desErr.message || "")) {
        throw desErr;
      }

      setStudents((stData || []) as EstudianteRow[]);
      setDestrezas((desData || []) as DestrezaRow[]);
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "Error al cargar estudiantes y destrezas."),
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [courseId, showToast]);

  const loadEvaluations = useCallback(async () => {
    if (!courseId) return;
    try {
      const [{ data: cotData }, { data: platData }] = await Promise.all([
        (supabase as any)
          .from("inicial_lista_cotejo")
          .select("*")
          .eq("curso_id", courseId)
          .eq("trimestre", trimestre)
          .eq("semana", semana)
          .eq("experiencia_aprendizaje", experiencia.trim() || "ASÍ SOY YO")
          .eq("ambito", selectedAmbito),
        (supabase as any)
          .from("inicial_notas_plataforma")
          .select("*")
          .eq("curso_id", courseId)
          .eq("trimestre", trimestre),
      ]);

      const nextCotejo: Record<string, CotejoValor> = {};
      (cotData || []).forEach((row: any) => {
        if (row.estudiante_id && row.destreza_id && row.valor) {
          nextCotejo[`${row.estudiante_id}__${row.destreza_id}`] =
            row.valor as CotejoValor;
        }
      });
      setCotejoMap(nextCotejo);
      setIsEditingCotejo(Object.keys(nextCotejo).length === 0);

      const nextCuadro: Record<string, string> = {};
      (platData || []).forEach((row: any) => {
        if (row.estudiante_id && row.destreza_id && row.calificacion) {
          nextCuadro[`${row.estudiante_id}__${row.destreza_id}`] = String(
            row.calificacion
          );
        }
      });
      setCuadroMap(nextCuadro);
      setIsEditingCuadro(Object.keys(nextCuadro).length === 0);
    } catch {}
  }, [courseId, trimestre, semana, experiencia, selectedAmbito]);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

  useEffect(() => {
    loadEvaluations();
  }, [loadEvaluations]);

  const activeAmbitoDestrezas = useMemo(
    () => destrezas.filter((d) => d.ambito === selectedAmbito),
    [destrezas, selectedAmbito]
  );

  const handleToggleCotejo = (
    studentId: string,
    destrezaId: string,
    val: CotejoValor
  ) => {
    if (!isEditingCotejo) return;
    const key = `${studentId}__${destrezaId}`;
    setCotejoMap((prev) => {
      const copy = { ...prev };
      if (copy[key] === val) {
        delete copy[key];
      } else {
        copy[key] = val;
      }
      return copy;
    });
  };

  const handleSaveCotejo = async () => {
    if (!courseId || activeAmbitoDestrezas.length === 0) {
      showToast("Agrega al menos una destreza en este ámbito antes de guardar.", "error");
      return;
    }
    setSaving(true);
    try {
      const expClean = experiencia.trim() || "ASÍ SOY YO";
      const rowsToUpsert: any[] = [];
      for (const st of students) {
        for (const des of activeAmbitoDestrezas) {
          const val = cotejoMap[`${st.id}__${des.id}`];
          if (!val) continue;
          rowsToUpsert.push({
            curso_id: courseId,
            estudiante_id: st.id,
            destreza_id: des.id,
            docente_id: docenteId || null,
            trimestre,
            semana,
            experiencia_aprendizaje: expClean,
            ambito: selectedAmbito,
            valor: val,
          });
        }
      }

      await (supabase as any)
        .from("inicial_lista_cotejo")
        .delete()
        .eq("curso_id", courseId)
        .eq("trimestre", trimestre)
        .eq("semana", semana)
        .eq("experiencia_aprendizaje", expClean)
        .eq("ambito", selectedAmbito);

      if (rowsToUpsert.length > 0) {
        const { error } = await (supabase as any)
          .from("inicial_lista_cotejo")
          .insert(rowsToUpsert);
        if (error) throw error;
      }

      setIsEditingCotejo(false);
      showToast(
        `Lista de cotejo guardada (${rowsToUpsert.length} registros).`,
        "success"
      );
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudo guardar la lista de cotejo."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSyncToCuadro = async () => {
    if (!courseId || activeAmbitoDestrezas.length === 0) {
      showToast("No hay destrezas registradas en este ámbito.", "error");
      return;
    }
    setSyncing(true);
    try {
      const rowsToSync: any[] = [];
      const updatedLocalCuadro = { ...cuadroMap };
      let skippedManual = 0;

      for (const st of students) {
        for (const des of activeAmbitoDestrezas) {
          const key = `${st.id}__${des.id}`;
          const cotVal = cotejoMap[key];
          if (!cotVal) continue;

          const existingGrade = updatedLocalCuadro[key];
          if (preserveManualOnSync && existingGrade) {
            skippedManual++;
            continue;
          }

          const mappedGrade = COTEJO_TO_MINEDUC[cotVal];
          updatedLocalCuadro[key] = mappedGrade;
          rowsToSync.push({
            curso_id: courseId,
            estudiante_id: st.id,
            destreza_id: des.id,
            docente_id: docenteId || null,
            trimestre,
            ambito: selectedAmbito,
            calificacion: mappedGrade,
          });
        }
      }

      if (rowsToSync.length === 0) {
        showToast(
          skippedManual > 0
            ? `Se conservaron ${skippedManual} calificaciones manuales existentes.`
            : "Marca evaluaciones en la Lista de Cotejo antes de sincronizar.",
          "error"
        );
        setSyncing(false);
        return;
      }

      const { error } = await (supabase as any)
        .from("inicial_notas_plataforma")
        .upsert(rowsToSync, {
          onConflict: "curso_id,estudiante_id,destreza_id,trimestre",
        });

      if (error) throw error;
      setCuadroMap(updatedLocalCuadro);
      setIsEditingCuadro(false);
      showToast(
        `Sincronizadas ${rowsToSync.length} calificaciones al Cuadro General.${
          skippedManual > 0 ? ` (${skippedManual} manuales conservadas)` : ""
        }`,
        "success"
      );
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "Error al sincronizar con el Cuadro General."),
        "error"
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveCuadro = async () => {
    if (!courseId || activeAmbitoDestrezas.length === 0) {
      showToast("Agrega al menos una destreza en este ámbito.", "error");
      return;
    }
    setSaving(true);
    try {
      const rowsToUpsert: any[] = [];
      for (const st of students) {
        for (const des of activeAmbitoDestrezas) {
          const grade = cuadroMap[`${st.id}__${des.id}`];
          if (!grade) continue;
          rowsToUpsert.push({
            curso_id: courseId,
            estudiante_id: st.id,
            destreza_id: des.id,
            docente_id: docenteId || null,
            trimestre,
            ambito: selectedAmbito,
            calificacion: grade,
          });
        }
      }

      await (supabase as any)
        .from("inicial_notas_plataforma")
        .delete()
        .eq("curso_id", courseId)
        .eq("trimestre", trimestre)
        .eq("ambito", selectedAmbito);

      if (rowsToUpsert.length > 0) {
        const { error } = await (supabase as any)
          .from("inicial_notas_plataforma")
          .insert(rowsToUpsert);
        if (error) throw error;
      }

      setIsEditingCuadro(false);
      showToast(
        `Cuadro General guardado (${rowsToUpsert.length} calificaciones).`,
        "success"
      );
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudo guardar el Cuadro General."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddCustomAmbito = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newAmbitoName.trim();
    if (!clean) return;
    setCustomAmbitos((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setSelectedAmbito(clean);
    setNewAmbitoName("");
    setShowAddAmbitoModal(false);
    showToast(`Ámbito "${clean}" agregado. Ya puedes registrar sus destrezas.`, "success");
  };

  const openNewDestreza = () => {
    setEditingDestreza(null);
    setDestrezaCodigo(`D.${activeAmbitoDestrezas.length + 1}`);
    setDestrezaDesc("");
    setShowDestrezaModal(true);
  };

  const openEditDestreza = (d: DestrezaRow) => {
    setEditingDestreza(d);
    setDestrezaCodigo(d.codigo_destreza);
    setDestrezaDesc(d.descripcion);
    setShowDestrezaModal(true);
  };

  const handleSaveDestreza = async (e: React.FormEvent) => {
    e.preventDefault();
    const codigo = destrezaCodigo.trim();
    const desc = destrezaDesc.trim();
    if (!codigo || !desc) {
      showToast("Completa el código y la descripción de la destreza.", "error");
      return;
    }

    setSaving(true);
    try {
      if (editingDestreza) {
        const { data, error } = await (supabase as any)
          .from("inicial_destrezas")
          .update({ codigo_destreza: codigo, descripcion: desc })
          .eq("id", editingDestreza.id)
          .select("*")
          .single();
        if (error) throw error;
        setDestrezas((prev) =>
          prev.map((item) =>
            item.id === editingDestreza.id ? (data as DestrezaRow) : item
          )
        );
        showToast("Destreza actualizada correctamente.", "success");
      } else {
        const { data, error } = await (supabase as any)
          .from("inicial_destrezas")
          .insert([
            {
              curso_id: courseId,
              ambito: selectedAmbito,
              codigo_destreza: codigo,
              descripcion: desc,
              orden: activeAmbitoDestrezas.length + 1,
            },
          ])
          .select("*")
          .single();
        if (error) throw error;
        setDestrezas((prev) => [...prev, data as DestrezaRow]);
        showToast("Destreza agregada al ámbito.", "success");
      }
      setShowDestrezaModal(false);
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "Error al guardar la destreza."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDestreza = async (d: DestrezaRow) => {
    try {
      const { error } = await (supabase as any)
        .from("inicial_destrezas")
        .delete()
        .eq("id", d.id);
      if (error) throw error;
      setDestrezas((prev) => prev.filter((item) => item.id !== d.id));
      showToast("Destreza eliminada.", "success");
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudo eliminar la destreza."),
        "error"
      );
    }
  };

  const handleImportDestrezas = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = importText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      showToast("Ingresa al menos una línea para importar.", "error");
      return;
    }

    setSaving(true);
    try {
      const baseIdx = activeAmbitoDestrezas.length;
      const rows = lines.map((line, i) => {
        const parts = line.split("|").map((p) => p.trim());
        if (parts.length >= 2 && parts[0]) {
          return {
            curso_id: courseId,
            ambito: selectedAmbito,
            codigo_destreza: parts[0],
            descripcion: parts.slice(1).join(" "),
            orden: baseIdx + i + 1,
          };
        }
        return {
          curso_id: courseId,
          ambito: selectedAmbito,
          codigo_destreza: `D.${baseIdx + i + 1}`,
          descripcion: line,
          orden: baseIdx + i + 1,
        };
      });

      const { data, error } = await (supabase as any)
        .from("inicial_destrezas")
        .insert(rows)
        .select("*");
      if (error) throw error;
      setDestrezas((prev) => [...prev, ...((data || []) as DestrezaRow[])]);
      setImportText("");
      setShowImportModal(false);
      showToast(`Importadas ${rows.length} destrezas en ${selectedAmbito}.`, "success");
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "Error al importar destrezas."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportPlataformaExcel = () => {
    if (students.length === 0) {
      showToast("No hay estudiantes para exportar.", "error");
      return;
    }
    setExporting(true);
    try {
      const wb = XLSX.utils.book_new();
      const usedSheets = new Set<string>();

      for (const amb of allAmbitos) {
        const ambDestrezas = destrezas.filter((d) => d.ambito === amb);
        const headers = [
          "N°",
          "CÉDULA",
          "ESTUDIANTE",
          ...ambDestrezas.map(
            (d) => `${d.codigo_destreza} - ${d.descripcion.slice(0, 60)}`
          ),
        ];

        const aoa: any[][] = [
          ['UNIDAD EDUCATIVA "PICHINCHA" - AMIE 17H01836'],
          [`CUADRO GENERAL DE PLATAFORMA MINEDEC - ${courseName.toUpperCase()}`],
          [`ÁMBITO: ${amb.toUpperCase()} | TRIMESTRE ${trimestre}`],
          [],
          headers,
        ];

        students.forEach((st, idx) => {
          const fullName =
            st.nombres_completos || `${st.apellidos || ""} ${st.nombres || ""}`.trim();
          const gradesCols = ambDestrezas.map(
            (d) => cuadroMap[`${st.id}__${d.id}`] || ""
          );
          aoa.push([idx + 1, st.cedula || "", fullName, ...gradesCols]);
        });

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!cols"] = [
          { wch: 5 },
          { wch: 14 },
          { wch: 36 },
          ...ambDestrezas.map(() => ({ wch: 24 })),
        ];
        const sheetName = sanitizeExcelSheetName(amb, usedSheets);
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
      }

      const safeCourse = courseName.replace(/[^a-zA-Z0-9]/g, "_");
      XLSX.writeFile(wb, `Cuadro_Plataforma_${safeCourse}_T${trimestre}.xlsx`);
      showToast("Excel de plataforma exportado con una hoja por ámbito.", "success");
    } catch (err: any) {
      showToast("Error al exportar Excel: " + (err?.message || ""), "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl text-white shadow-xl flex items-center gap-2.5 text-xs font-bold ${
            toast.type === "error" ? "bg-rose-700" : "bg-emerald-700"
          }`}
        >
          {toast.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black uppercase tracking-wider mb-1">
            Evaluación Cualitativa por Destrezas • {courseName}
          </span>
          <h2 className="text-lg font-black text-slate-900">
            Listas de Cotejo Semanales y Cuadros de Plataforma MINEDEC
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("cotejo")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
              activeTab === "cotejo"
                ? "bg-[#103B8C] text-white border-[#103B8C] shadow-xs"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Lista de Cotejo Semanal</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("cuadro")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
              activeTab === "cuadro"
                ? "bg-[#103B8C] text-white border-[#103B8C] shadow-xs"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Cuadro General de Plataforma</span>
          </button>
        </div>
      </div>

      {activeTab === "cotejo" ? (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Experiencia de Aprendizaje
              </label>
              <input
                type="text"
                list="experiencias-list"
                value={experiencia}
                onChange={(e) => setExperiencia(e.target.value)}
                placeholder="Ej. ASÍ SOY YO"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <datalist id="experiencias-list">
                {PRESET_EXPERIENCIAS.map((ex) => (
                  <option key={ex} value={ex} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Semana
              </label>
              <select
                value={semana}
                onChange={(e) => setSemana(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {SEMANAS_LIST.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Ámbito de Desarrollo
              </label>
              <select
                value={selectedAmbito}
                onChange={(e) => setSelectedAmbito(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {allAmbitos.map((amb) => (
                  <option key={amb} value={amb}>
                    {amb}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                Trimestre
              </label>
              <select
                value={trimestre}
                onChange={(e) => setTrimestre(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value={1}>Trimestre 1</option>
                <option value={2}>Trimestre 2</option>
                <option value={3}>Trimestre 3</option>
              </select>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                A = Adquirida (A-)
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-bold">
                EP = En Proceso (B+)
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                I = Iniciada (C+)
              </span>
              <label className="inline-flex items-center gap-1.5 text-slate-600 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveManualOnSync}
                  onChange={(e) => setPreserveManualOnSync(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Conservar notas editadas manualmente al sincronizar</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openNewDestreza}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-200"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar Destreza</span>
              </button>

              {!isEditingCotejo ? (
                <button
                  type="button"
                  onClick={() => setIsEditingCotejo(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Editar Notas</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => loadEvaluations()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-300"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancelar Edición</span>
                </button>
              )}

              <button
                type="button"
                disabled={saving || !isEditingCotejo}
                onClick={handleSaveCotejo}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>
                  {isEditingCotejo ? "Guardar Lista de Cotejo" : "Modo Lectura"}
                </span>
              </button>

              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncToCuadro}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                {syncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Sincronizar con Cuadro General</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            {loading ? (
              <div className="p-10 text-center text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-700 mb-2" />
                <p className="text-xs">Cargando nómina y destrezas...</p>
              </div>
            ) : activeAmbitoDestrezas.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-xs font-bold text-slate-700">
                  Aún no hay destrezas registradas en &quot;{selectedAmbito}&quot; para {courseName}.
                </p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={openNewDestreza}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] text-white text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar Primera Destreza</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold border border-slate-200"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Importar Varias</span>
                  </button>
                </div>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                    <th className="py-3 px-4 sticky left-0 bg-slate-50 z-10 min-w-[230px]">
                      Estudiante
                    </th>
                    {activeAmbitoDestrezas.map((des) => (
                      <th key={des.id} className="py-3 px-3 min-w-[165px] text-center">
                        <div className="font-black text-[#103B8C]">
                          {des.codigo_destreza}
                        </div>
                        <div className="text-[10px] font-medium text-slate-500 line-clamp-2 normal-case mt-0.5">
                          {des.descripcion}
                        </div>
                      </th>
                    ))}
                    <th className="py-3 px-4 text-center min-w-[130px]">Resumen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {students.map((st, idx) => {
                    let countA = 0;
                    let countEP = 0;
                    let countI = 0;
                    activeAmbitoDestrezas.forEach((d) => {
                      const v = cotejoMap[`${st.id}__${d.id}`];
                      if (v === "A") countA++;
                      else if (v === "EP") countEP++;
                      else if (v === "I") countI++;
                    });
                    const fullName =
                      st.nombres_completos ||
                      `${st.apellidos || ""} ${st.nombres || ""}`.trim();

                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 sticky left-0 bg-white z-10 font-bold text-slate-900">
                          <span className="text-slate-400 font-mono mr-1.5">
                            {idx + 1}.
                          </span>
                          {fullName}
                        </td>
                        {activeAmbitoDestrezas.map((des) => {
                          const curVal = cotejoMap[`${st.id}__${des.id}`];
                          return (
                            <td key={des.id} className="py-2 px-2 text-center">
                              <div className="inline-flex items-center gap-1">
                                {(["A", "EP", "I"] as CotejoValor[]).map((chip) => {
                                  const isOn = curVal === chip;
                                  const cls =
                                    chip === "A"
                                      ? isOn
                                        ? "bg-emerald-700 text-white border-emerald-700"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                      : chip === "EP"
                                      ? isOn
                                        ? "bg-amber-600 text-white border-amber-600"
                                        : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
                                      : isOn
                                      ? "bg-rose-700 text-white border-rose-700"
                                      : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100";
                                  return (
                                    <button
                                      key={chip}
                                      type="button"
                                      disabled={!isEditingCotejo}
                                      onClick={() =>
                                        handleToggleCotejo(st.id, des.id, chip)
                                      }
                                      className={`px-2 py-1 rounded-lg border text-[11px] font-black transition-colors disabled:opacity-65 disabled:cursor-not-allowed ${cls}`}
                                    >
                                      {chip}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        })}
                        <td className="py-2 px-3 text-center font-mono text-[11px] font-bold whitespace-nowrap">
                          <span className="text-emerald-700">A:{countA}</span>{" "}
                          <span className="text-amber-700">EP:{countEP}</span>{" "}
                          <span className="text-rose-700">I:{countI}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="relative z-20 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase text-slate-500 tracking-wider">
                Ámbitos de Desarrollo y Aprendizaje ({allAmbitos.length})
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={trimestre}
                  onChange={(e) => setTrimestre(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800"
                >
                  <option value={1}>Trimestre 1</option>
                  <option value={2}>Trimestre 2</option>
                  <option value={3}>Trimestre 3</option>
                </select>
                <button
                  type="button"
                  onClick={() => setShowAddAmbitoModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-200"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-[#103B8C]" />
                  <span>+ Agregar Ámbito / Cuadro</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {allAmbitos.map((amb) => {
                const isActive = amb === selectedAmbito;
                return (
                  <button
                    key={amb}
                    type="button"
                    onClick={() => setSelectedAmbito(amb)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                      isActive
                        ? "bg-[#103B8C] text-white border-[#103B8C] shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {amb}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openNewDestreza}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-200"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar Destreza</span>
              </button>
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-200"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Importar Destrezas</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isEditingCuadro ? (
                <button
                  type="button"
                  onClick={() => setIsEditingCuadro(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Editar Notas</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => loadEvaluations()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-300"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancelar Edición</span>
                </button>
              )}

              <button
                type="button"
                disabled={saving || !isEditingCuadro}
                onClick={handleSaveCuadro}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>
                  {isEditingCuadro ? "Guardar Cuadro General" : "Modo Lectura"}
                </span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportPlataformaExcel}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                {exporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Exportar Excel Plataforma (.xlsx)</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            {loading ? (
              <div className="p-10 text-center text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-700 mb-2" />
                <p className="text-xs">Cargando cuadro cualitativo...</p>
              </div>
            ) : activeAmbitoDestrezas.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-xs font-bold text-slate-700">
                  No hay destrezas configuradas en &quot;{selectedAmbito}&quot;.
                </p>
                <button
                  type="button"
                  onClick={openNewDestreza}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar Destreza</span>
                </button>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                    <th className="py-3 px-4 sticky left-0 bg-slate-50 z-10 min-w-[230px]">
                      Estudiante
                    </th>
                    {activeAmbitoDestrezas.map((des) => (
                      <th key={des.id} className="py-3 px-3 min-w-[160px] text-center">
                        <div className="flex items-center justify-center gap-1">
                          <span className="font-black text-[#103B8C]">
                            {des.codigo_destreza}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditDestreza(des)}
                            title="Editar destreza"
                            className="p-0.5 text-slate-400 hover:text-blue-700"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteDestreza(des)}
                            title="Eliminar destreza"
                            className="p-0.5 text-slate-400 hover:text-rose-700"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="text-[10px] font-medium text-slate-500 line-clamp-2 normal-case mt-0.5">
                          {des.descripcion}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {students.map((st, idx) => {
                    const fullName =
                      st.nombres_completos ||
                      `${st.apellidos || ""} ${st.nombres || ""}`.trim();

                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 sticky left-0 bg-white z-10 font-bold text-slate-900">
                          <span className="text-slate-400 font-mono mr-1.5">
                            {idx + 1}.
                          </span>
                          {fullName}
                        </td>
                        {activeAmbitoDestrezas.map((des) => {
                          const key = `${st.id}__${des.id}`;
                          const val = cuadroMap[key] || "";
                          return (
                            <td key={des.id} className="py-2 px-2 text-center">
                              <select
                                value={val}
                                disabled={!isEditingCuadro}
                                onChange={(e) =>
                                  setCuadroMap((prev) => ({
                                    ...prev,
                                    [key]: e.target.value,
                                  }))
                                }
                                className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                              >
                                <option value="">—</option>
                                {MINEDUC_CUALITATIVA_SCALE.map((sc) => (
                                  <option key={sc} value={sc}>
                                    {sc}
                                  </option>
                                ))}
                              </select>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {showAddAmbitoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="text-sm font-black text-slate-900">
                Agregar Ámbito / Cuadro Adicional
              </h3>
              <button
                type="button"
                onClick={() => setShowAddAmbitoModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddCustomAmbito} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nombre del Ámbito o Cuadro *
                </label>
                <input
                  type="text"
                  required
                  value={newAmbitoName}
                  onChange={(e) => setNewAmbitoName(e.target.value)}
                  placeholder="Ej. Lengua Extranjera (Inglés) o Educación Cultural y Artística"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddAmbitoModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#103B8C] text-white text-xs font-bold"
                >
                  Agregar Ámbito
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDestrezaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="text-sm font-black text-slate-900">
                {editingDestreza ? "Editar Destreza" : "Nueva Destreza"} ({selectedAmbito})
              </h3>
              <button
                type="button"
                onClick={() => setShowDestrezaModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveDestreza} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Código de Destreza *
                </label>
                <input
                  type="text"
                  required
                  value={destrezaCodigo}
                  onChange={(e) => setDestrezaCodigo(e.target.value)}
                  placeholder="Ej. M.1.4.1 o D.1"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Descripción / Indicador *
                </label>
                <textarea
                  rows={3}
                  required
                  value={destrezaDesc}
                  onChange={(e) => setDestrezaDesc(e.target.value)}
                  placeholder="Describe la destreza o indicador de evaluación..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDestrezaModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#103B8C] text-white text-xs font-bold disabled:opacity-50"
                >
                  {saving ? "Guardando..." : "Guardar Destreza"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="text-sm font-black text-slate-900">
                Importar Destrezas en {selectedAmbito}
              </h3>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleImportDestrezas} className="p-5 space-y-4">
              <p className="text-xs text-slate-600">
                Pega una destreza por línea usando el formato <code className="font-mono font-bold">CÓDIGO | DESCRIPCIÓN</code> (o solo la descripción para numeración automática).
              </p>
              <textarea
                rows={6}
                required
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={"D.1 | Comunica algunos datos de su identidad como nombre y edad\nD.2 | Se lava las manos y practica hábitos de higiene"}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#103B8C] text-white text-xs font-bold disabled:opacity-50"
                >
                  {saving ? "Importando..." : "Importar Destrezas"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
