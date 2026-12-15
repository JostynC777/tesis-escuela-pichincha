"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import { Curso, Estudiante, PerfilUsuario } from "@/types/database.types";
import {
  MessageSquare,
  Send,
  Users,
  GraduationCap,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Paperclip,
  Phone,
  Mail,
  Clock,
  Check,
} from "lucide-react";

interface DeceMensajeRow {
  id: string;
  tipo_destinatario: "docente" | "padre";
  destinatario_id: string | null;
  destinatario_nombre: string;
  estudiante_id: string | null;
  estudiante_nombre: string | null;
  asunto: string;
  mensaje: string;
  prioridad: "Informativo" | "Citación" | "Urgente" | string;
  formato_id: string | null;
  formato_nombre: string | null;
  formato_url: string | null;
  telefono_contacto: string | null;
  estado: "Enviado" | "Leído" | string;
  leido: boolean;
  remitente_id: string | null;
  remitente_nombre: string | null;
  created_at: string;
}

interface DeceFormatoOption {
  id: string;
  titulo: string;
  archivo_url: string;
  archivo_nombre: string;
}

function formatWhatsAppUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, "");
  const ecuadorDigits =
    digits.startsWith("0") && digits.length === 10
      ? `593${digits.slice(1)}`
      : digits;
  return `https://wa.me/${ecuadorDigits}?text=${encodeURIComponent(text)}`;
}

export default function DeceMensajesPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [senderId, setSenderId] = useState("");
  const [senderName, setSenderName] = useState("DECE Institucional");

  const [activeTab, setActiveTab] = useState<"docente" | "padre">("docente");
  const [teachers, setTeachers] = useState<PerfilUsuario[]>([]);
  const [courses, setCourses] = useState<Curso[]>([]);
  const [students, setStudents] = useState<Estudiante[]>([]);
  const [formatos, setFormatos] = useState<DeceFormatoOption[]>([]);
  const [mensajes, setMensajes] = useState<DeceMensajeRow[]>([]);

  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);
  const [courseFilter, setCourseFilter] = useState<string>("ALL");
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [asunto, setAsunto] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [prioridad, setPrioridad] = useState<"Informativo" | "Citación" | "Urgente">(
    "Informativo"
  );
  const [selectedFormatoId, setSelectedFormatoId] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(
    null
  );

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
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
      setSenderId(scope.profileId);
      setSenderName(scope.nombresCompletos || "DECE Institucional");

      const [tRes, cRes, sRes, fRes, mRes] = await Promise.all([
        supabase
          .from("perfiles_usuarios")
          .select("*")
          .eq("rol", "docente")
          .order("nombres_completos"),
        supabase.from("cursos").select("*").order("orden"),
        supabase
          .from("estudiantes")
          .select("*, curso:cursos(id, nombre, tutor_id)")
          .eq("activo", true)
          .order("apellidos"),
        (supabase as any)
          .from("dece_formatos")
          .select("id, titulo, archivo_url, archivo_nombre")
          .order("created_at", { ascending: false }),
        (supabase as any)
          .from("dece_mensajes")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      if (tRes.data) setTeachers(tRes.data as unknown as PerfilUsuario[]);
      if (cRes.data) setCourses(cRes.data as unknown as Curso[]);
      if (sRes.data) setStudents(sRes.data as unknown as Estudiante[]);
      if (!fRes.error && Array.isArray(fRes.data)) {
        setFormatos(fRes.data as DeceFormatoOption[]);
      }
      if (!mRes.error && Array.isArray(mRes.data)) {
        setMensajes(mRes.data as DeceMensajeRow[]);
      }

      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const estId = params.get("estudianteId");
        const tutorId = params.get("tutorId");
        if (estId) setSelectedStudentId(estId);
        if (tutorId) {
          setSelectedTeacherIds([tutorId]);
          setActiveTab("docente");
        }
      }
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "Error al cargar la mensajería DECE."),
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredStudents = useMemo(() => {
    if (courseFilter === "ALL") return students;
    return students.filter((s) => s.curso_id === courseFilter);
  }, [students, courseFilter]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  const toggleTeacher = (id: string) => {
    setSelectedTeacherIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;

    if (!asunto.trim() || !mensaje.trim()) {
      showToast("Asunto y mensaje son obligatorios.", "error");
      return;
    }

    const attachment = formatos.find((f) => f.id === selectedFormatoId) || null;

    if (activeTab === "docente" && selectedTeacherIds.length === 0) {
      showToast("Selecciona al menos un docente destinatario.", "error");
      return;
    }
    if (activeTab === "padre" && !selectedStudent) {
      showToast("Selecciona un estudiante para dirigir el comunicado.", "error");
      return;
    }

    setSending(true);
    try {
      const studentName = selectedStudent
        ? `${selectedStudent.apellidos} ${selectedStudent.nombres}`.trim()
        : null;

      const payloads =
        activeTab === "docente"
          ? selectedTeacherIds.map((tId) => {
              const teacher = teachers.find((t) => t.id === tId);
              return {
                tipo_destinatario: "docente",
                destinatario_id: tId,
                destinatario_nombre: teacher?.nombres_completos || "Docente",
                estudiante_id: selectedStudent ? selectedStudent.id : null,
                estudiante_nombre: studentName,
                asunto: asunto.trim(),
                mensaje: mensaje.trim(),
                prioridad,
                formato_id: attachment ? attachment.id : null,
                formato_nombre: attachment ? attachment.titulo : null,
                formato_url: attachment ? attachment.archivo_url : null,
                telefono_contacto: null,
                estado: "Enviado",
                leido: false,
                remitente_id: senderId || null,
                remitente_nombre: senderName,
              };
            })
          : [
              {
                tipo_destinatario: "padre",
                destinatario_id: selectedStudent!.id,
                destinatario_nombre:
                  selectedStudent!.nombre_representante ||
                  `Representante de ${studentName}`,
                estudiante_id: selectedStudent!.id,
                estudiante_nombre: studentName,
                asunto: asunto.trim(),
                mensaje: mensaje.trim(),
                prioridad,
                formato_id: attachment ? attachment.id : null,
                formato_nombre: attachment ? attachment.titulo : null,
                formato_url: attachment ? attachment.archivo_url : null,
                telefono_contacto: selectedStudent!.telefono_representante || null,
                estado: "Enviado",
                leido: false,
                remitente_id: senderId || null,
                remitente_nombre: senderName,
              },
            ];

      const { error } = await (supabase as any)
        .from("dece_mensajes")
        .insert(payloads);
      if (error) throw error;

      showToast(
        activeTab === "docente"
          ? `Mensaje enviado a ${payloads.length} docente(s).`
          : "Comunicado registrado para el representante.",
        "success"
      );

      setAsunto("");
      setMensaje("");
      setSelectedFormatoId("");
      if (activeTab === "docente") setSelectedTeacherIds([]);
      await loadAll();
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudo enviar el mensaje DECE."),
        "error"
      );
    } finally {
      setSending(false);
    }
  };

  if (!authorized && loading) {
    return (
      <div className="p-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
        <span>Cargando mensajería DECE...</span>
      </div>
    );
  }

  if (!authorized) return null;

  const repPhone = selectedStudent?.telefono_representante || "";
  const composedEmailText = `Estimado/a ${
    selectedStudent?.nombre_representante || "Representante"
  },\n\nLe saludamos del Departamento de Consejería Estudiantil (DECE) de la Unidad Educativa "Pichincha" respecto al estudiante ${
    selectedStudent ? `${selectedStudent.apellidos} ${selectedStudent.nombres}` : ""
  }.\n\nAsunto: ${asunto}\n${mensaje}`;

  return (
    <div className="space-y-6 pb-12">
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

      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 text-xs font-bold uppercase tracking-wider mb-1">
          <MessageSquare className="w-4 h-4" />
          <span>Comunicación Oficial DECE</span>
        </div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100">
          Mensajería a Docentes y Familias
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Envía citaciones, avisos y seguimiento estudiantil a docentes o representantes legales.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("docente")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === "docente"
              ? "bg-[#103B8C] text-white shadow-sm"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Para Docentes</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("padre")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === "padre"
              ? "bg-[#103B8C] text-white shadow-sm"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Para Padres / Representantes</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSend}
          className="lg:col-span-6 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
        >
          <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
            {activeTab === "docente"
              ? "Nuevo Mensaje para Docentes"
              : "Nuevo Comunicado para Padres / Representantes"}
          </h2>

          {activeTab === "docente" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Docentes Destinatarios ({selectedTeacherIds.length} seleccionados): *
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedTeacherIds(
                      selectedTeacherIds.length === teachers.length
                        ? []
                        : teachers.map((t) => t.id)
                    )
                  }
                  className="text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  {selectedTeacherIds.length === teachers.length
                    ? "Limpiar selección"
                    : "Seleccionar todos"}
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 p-2 space-y-1 bg-slate-50 dark:bg-slate-800/40">
                {teachers.map((t) => {
                  const checked = selectedTeacherIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                        checked
                          ? "bg-blue-50 dark:bg-blue-500/20 text-blue-900 dark:text-blue-200 font-bold"
                          : "text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTeacher(t.id)}
                      />
                      <span className="truncate">{t.nombres_completos}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Filtrar por Curso:
              </label>
              <select
                value={courseFilter}
                onChange={(e) => {
                  setCourseFilter(e.target.value);
                  setSelectedStudentId("");
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
              >
                <option value="ALL">Todos los Cursos ({courses.length})</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Estudiante {activeTab === "padre" ? "*" : "(Opcional)"}:
              </label>
              <select
                value={selectedStudentId}
                required={activeTab === "padre"}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
              >
                <option value="">
                  {activeTab === "padre"
                    ? "Selecciona un estudiante"
                    : "Ninguno / General"}
                </option>
                {filteredStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.apellidos} {s.nombres}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {activeTab === "padre" && selectedStudent && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-100 block">
                    Representante:{" "}
                    {selectedStudent.nombre_representante || "No registrado"}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Teléfono: {repPhone || "Sin teléfono"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {repPhone && (
                    <a
                      href={formatWhatsAppUrl(repPhone, composedEmailText)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>WhatsApp Web</span>
                    </a>
                  )}
                  <a
                    href={`mailto:?subject=${encodeURIComponent(
                      asunto || "Comunicado DECE - Unidad Educativa Pichincha"
                    )}&body=${encodeURIComponent(composedEmailText)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Correo</span>
                  </a>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Prioridad: *
              </label>
              <select
                value={prioridad}
                onChange={(e) => setPrioridad(e.target.value as any)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700"
              >
                <option value="Informativo">Informativo</option>
                <option value="Citación">Citación</option>
                <option value="Urgente">Urgente</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Adjuntar Formato DECE (Opcional):
              </label>
              <select
                value={selectedFormatoId}
                onChange={(e) => setSelectedFormatoId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
              >
                <option value="">Sin archivo adjunto</option>
                {formatos.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.titulo}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Asunto: *
            </label>
            <input
              type="text"
              required
              value={asunto}
              onChange={(e) => setAsunto(e.target.value)}
              placeholder="Ej. Citación a entrevista DECE / Seguimiento estudiantil"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Mensaje: *
            </label>
            <textarea
              rows={4}
              required
              value={mensaje}
              onChange={(e) => setMensaje(e.target.value)}
              placeholder="Redacta el comunicado, fecha de citación o recomendaciones..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
            />
          </div>

          <button
            type="submit"
            disabled={sending}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>{sending ? "Enviando..." : "Enviar y Registrar en Historial"}</span>
          </button>
        </form>

        <div className="lg:col-span-6 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
              Historial de Mensajes Enviados ({mensajes.length})
            </h2>
          </div>

          {mensajes.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl">
              Aún no se han enviado mensajes desde el módulo DECE.
            </div>
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
              {mensajes.map((m) => (
                <div
                  key={m.id}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          m.tipo_destinatario === "docente"
                            ? "bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300"
                            : "bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {m.tipo_destinatario === "docente" ? "Docente" : "Padre / Familia"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          m.prioridad === "Urgente"
                            ? "bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300"
                            : m.prioridad === "Citación"
                            ? "bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {m.prioridad}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        m.leido || m.estado === "Leído"
                          ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                          : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {m.leido || m.estado === "Leído" ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      <span>{m.leido || m.estado === "Leído" ? "Leído" : "Enviado"}</span>
                    </span>
                  </div>

                  <p className="text-xs font-black text-slate-900 dark:text-slate-100">
                    {m.asunto}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Para: <strong>{m.destinatario_nombre}</strong>
                    {m.estudiante_nombre ? ` • Estudiante: ${m.estudiante_nombre}` : ""}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line">
                    {m.mensaje}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-slate-400">
                    <span>
                      {new Date(m.created_at).toLocaleString("es-EC")}
                    </span>
                    {m.formato_url && (
                      <a
                        href={m.formato_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-bold hover:underline"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>{m.formato_nombre || "Ver formato adjunto"}</span>
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
