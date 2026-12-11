"use client";

import React, { useState, useEffect } from "react";
import { formatGrade, getMinEducGradeScale } from "@/lib/utils";
import {
  normalizeGradeInput,
  parseValidatedGrade,
  safeFiniteNumber,
} from "@/lib/formValidation";
import { X, Save, Calculator, AlertTriangle } from "lucide-react";

export interface StudentGradeRecord {
  id: string;
  studentCode: string;
  studentName: string;
  gradeAndSection: string;
  parentName: string;
  parentPhone: string;
  trimestre1: number;
  trimestre2: number;
  trimestre3: number;
  promedioAnual: number;
  asistenciaPorcentaje: number;
  faltasInjustificadas?: number;
  escalaMinEduc: "DAR" | "AAR" | "PAAR" | "NAAR";
  alertaRiesgo: "normal" | "moderado" | "critico";
  motivoAlerta?: string;
}

interface GradeEditorModalProps {
  student: StudentGradeRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updated: StudentGradeRecord) => void;
}

export function GradeEditorModal({
  student,
  isOpen,
  onClose,
  onSave,
}: GradeEditorModalProps) {
  const [t1Raw, setT1Raw] = useState<string>("");
  const [t2Raw, setT2Raw] = useState<string>("");
  const [t3Raw, setT3Raw] = useState<string>("");
  const [motivo, setMotivo] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);

  useEffect(() => {
    if (student) {
      const v1 = safeFiniteNumber(student.trimestre1, 0);
      const v2 = safeFiniteNumber(student.trimestre2, 0);
      const v3 = safeFiniteNumber(student.trimestre3, 0);
      setT1Raw(v1 > 0 ? String(v1) : "");
      setT2Raw(v2 > 0 ? String(v2) : "");
      setT3Raw(v3 > 0 ? String(v3) : "");
      setMotivo(student.motivoAlerta || "");
      setSaving(false);
    }
  }, [student]);

  if (!isOpen || !student) return null;

  const p1 = parseValidatedGrade(t1Raw);
  const p2 = parseValidatedGrade(t2Raw);
  const p3 = parseValidatedGrade(t3Raw);
  const hasInvalid = !p1.valid || !p2.valid || !p3.valid;

  const n1 = p1.value ?? 0;
  const n2 = p2.value ?? 0;
  const n3 = p3.value ?? 0;
  const rawAvg = Number(((n1 + n2 + n3) / 3).toFixed(2));
  const calculatedPromedio = Number.isFinite(rawAvg) ? rawAvg : 0;
  const scale = getMinEducGradeScale(calculatedPromedio);

  const handleKeyDownBlock = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (["e", "E", "+", "-", " "].includes(e.key)) {
      e.preventDefault();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasInvalid || saving) return;
    setSaving(true);

    const alertaRiesgo: "normal" | "moderado" | "critico" =
      calculatedPromedio < 6.0
        ? "critico"
        : calculatedPromedio < 7.0
        ? "moderado"
        : "normal";

    onSave({
      ...student,
      trimestre1: Number(n1.toFixed(2)),
      trimestre2: Number(n2.toFixed(2)),
      trimestre3: Number(n3.toFixed(2)),
      promedioAnual: calculatedPromedio,
      escalaMinEduc: scale.code,
      alertaRiesgo,
      motivoAlerta: motivo.trim(),
    });
    setSaving(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 border border-slate-200 shadow-2xl relative">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <span className="text-[11px] font-bold uppercase text-blue-700 block">
              Registro Trimestral de Calificaciones (MINEDEC)
            </span>
            <h3 className="text-lg font-black text-slate-900 mt-0.5">
              {student.studentName}
            </h3>
            <p className="text-xs text-slate-500 font-mono">
              Cód: {student.studentCode} • {student.gradeAndSection}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                1er Trimestre
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={t1Raw}
                placeholder="0.00"
                onKeyDown={handleKeyDownBlock}
                onChange={(e) => setT1Raw(normalizeGradeInput(e.target.value))}
                className={`w-full px-3 py-2 rounded-xl font-mono text-center text-sm font-bold outline-none ${
                  !p1.valid
                    ? "bg-[#FEF2F2] border-2 border-[#B91C1C] text-[#B91C1C]"
                    : "bg-slate-50 border border-slate-300 text-slate-900 focus:border-blue-600 focus:bg-white"
                }`}
              />
              <span className="text-[10px] text-slate-400 text-center block mt-1">Sobre 10 pts</span>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                2do Trimestre
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={t2Raw}
                placeholder="0.00"
                onKeyDown={handleKeyDownBlock}
                onChange={(e) => setT2Raw(normalizeGradeInput(e.target.value))}
                className={`w-full px-3 py-2 rounded-xl font-mono text-center text-sm font-bold outline-none ${
                  !p2.valid
                    ? "bg-[#FEF2F2] border-2 border-[#B91C1C] text-[#B91C1C]"
                    : "bg-slate-50 border border-slate-300 text-slate-900 focus:border-blue-600 focus:bg-white"
                }`}
              />
              <span className="text-[10px] text-slate-400 text-center block mt-1">Sobre 10 pts</span>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                3er Trimestre
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={t3Raw}
                placeholder="0.00"
                onKeyDown={handleKeyDownBlock}
                onChange={(e) => setT3Raw(normalizeGradeInput(e.target.value))}
                className={`w-full px-3 py-2 rounded-xl font-mono text-center text-sm font-bold outline-none ${
                  !p3.valid
                    ? "bg-[#FEF2F2] border-2 border-[#B91C1C] text-[#B91C1C]"
                    : "bg-slate-50 border border-slate-300 text-slate-900 focus:border-blue-600 focus:bg-white"
                }`}
              />
              <span className="text-[10px] text-slate-400 text-center block mt-1">Sobre 10 pts</span>
            </div>
          </div>

          {hasInvalid && (
            <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>La nota debe ser un número entre 0.00 y 10.00</span>
            </div>
          )}

          {/* Real-time calculated Promedio Anual */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-blue-100 text-blue-700">
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] text-slate-500 font-medium block">
                  Promedio Anual Automático:
                </span>
                <span className="text-xl font-mono font-black text-slate-900">
                  {formatGrade(calculatedPromedio)} / 10.00
                </span>
              </div>
            </div>

            <div className="text-right">
              <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold border ${scale.badgeClass}`}>
                {scale.label}
              </span>
              {calculatedPromedio < 7.0 && (
                <span className="text-[10px] text-rose-600 font-bold block mt-1">
                  Requiere Refuerzo Pedagógico
                </span>
              )}
            </div>
          </div>

          {/* Observations & Reinforcement */}
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">
              Observaciones del Docente / Plan de Refuerzo Académico:
            </label>
            <textarea
              rows={2}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej. Estudiante requiere refuerzo en cálculo y lectura en casa..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-800 focus:border-blue-600 focus:bg-white outline-none"
            />
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={hasInvalid || saving}
              className="px-5 py-2.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? "Guardando..." : "Guardar Calificaciones Trimestrales"}</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}
