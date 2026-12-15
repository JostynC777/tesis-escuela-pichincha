"use client";

import React from "react";
import Link from "next/link";
import AnalyticsRiskDashboardPage from "@/app/dashboard/analytics/page";
import { Users, MessageSquare, FileText, ShieldAlert } from "lucide-react";

export default function DeceHomePage() {
  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs font-bold mb-2">
            <ShieldAlert className="w-4 h-4" />
            <span>Departamento de Consejería Estudiantil (DECE)</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100">
            Espacio de Bienestar y Seguimiento Estudiantil
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Unidad Educativa &quot;Pichincha&quot; • Atención integral, alertas tempranas y comunicación con docentes y familias.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/admin/students"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors"
          >
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Nómina de Estudiantes</span>
          </Link>
          <Link
            href="/dashboard/dece/mensajes"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Mensajería DECE</span>
          </Link>
          <Link
            href="/dashboard/dece/formatos"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm transition-colors"
          >
            <FileText className="w-4 h-4" />
            <span>Formatos y Documentos</span>
          </Link>
        </div>
      </div>

      <AnalyticsRiskDashboardPage />
    </div>
  );
}
