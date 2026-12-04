"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { CalendarioEvento } from "@/types/database.types";
import { formatEventDateLabel, formatEventTimeLabel } from "@/lib/calendarUtils";
import { Bell, Calendar, ArrowUpRight, School, Clock } from "lucide-react";

export function NewsAndEvents() {
  const [events, setEvents] = useState<CalendarioEvento[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    async function loadPublicEvents() {
      try {
        const { data, error } = await (supabase.from("calendario_eventos") as any)
          .select("id, titulo, descripcion, fecha, hora_inicio, tipo_audiencia")
          .eq("tipo_audiencia", "todos")
          .order("fecha", { ascending: true })
          .limit(6);

        if (!cancelled && !error && Array.isArray(data)) {
          setEvents(data as CalendarioEvento[]);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadPublicEvents();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section id="comunicados" className="py-16 md:py-24 bg-slate-50 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold mb-3 border border-amber-200">
              <Bell className="w-3.5 h-3.5 text-amber-700" />
              <span>Cartelera Informativa Oficial</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
              Comunicados y Agenda Institucional
            </h2>
            <p className="mt-2 text-slate-600 text-sm sm:text-base max-w-xl leading-relaxed">
              Manténgase informado sobre las convocatorias oficiales, entrega de libretas trimestrales y actividades comunitarias en Lloa.
            </p>
          </div>

          <div className="text-xs font-medium text-slate-500">
            Actualizado por la Dirección del Plantel
          </div>
        </div>

        {/* Announcements Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="rounded-2xl p-6 border border-slate-200 bg-white animate-pulse space-y-3"
              >
                <div className="h-4 w-28 bg-slate-200 rounded" />
                <div className="h-5 w-3/4 bg-slate-200 rounded" />
                <div className="h-4 w-full bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 border border-dashed border-slate-300 text-center space-y-2">
            <Bell className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">
              Sin comunicados públicos registrados aún.
            </p>
            <p className="text-xs text-slate-500">
              Inicia sesión en el Portal de Familias con la cédula del estudiante para revisar sus avisos y libreta escolar.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {events.map((ev) => {
              const timeLabel = formatEventTimeLabel(ev.hora_inicio);
              return (
                <div
                  key={ev.id}
                  className="rounded-2xl p-6 border border-slate-200 transition-all bg-white shadow-sm hover:shadow-md flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs mb-3">
                      <span className="px-2.5 py-0.5 rounded-full font-bold text-[11px] bg-blue-100 text-blue-800 border border-blue-200">
                        Agenda Institucional
                      </span>
                      <span className="text-slate-500 flex items-center gap-1.5 text-[11px] font-medium">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        {formatEventDateLabel(ev.fecha)}
                        {timeLabel && (
                          <span className="inline-flex items-center gap-1 ml-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {timeLabel}
                          </span>
                        )}
                      </span>
                    </div>

                    <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-2 leading-snug">
                      {ev.titulo}
                    </h3>

                    {ev.descripcion && (
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-4">
                        {ev.descripcion}
                      </p>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="flex items-center gap-1.5 font-medium">
                      <School className="w-3.5 h-3.5 text-blue-700" />
                      Escuela &quot;Pichincha&quot;
                    </span>

                    <Link
                      href="/"
                      className="font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-0.5"
                    >
                      Ingresar al portal <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
