"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { findPerfilUsuario, getUserCourseScope } from "@/lib/roleScope";
import { Estudiante } from "@/types/database.types";
import {
  User,
  School,
  Mail,
  ShieldCheck,
  Clock,
  Loader2,
  KeyRound,
  Eye,
  EyeOff,
  Lock,
  CheckCircle2,
  AlertCircle,
  Send,
  MessageSquare,
  FolderOpen,
  X,
} from "lucide-react";

interface MensajeDECEItem {
  id: string;
  docente_id: string;
  docente_nombre: string;
  estudiante_id: string | null;
  estudiante_nombre: string | null;
  curso_id: string | null;
  asunto: string;
  detalle: string;
  estado: "pendiente" | "revisado" | string;
  created_at: string;
}

export default function TeacherProfilePage() {
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [teacherProfile, setTeacherProfile] = useState<any>(null);
  const [teacherAssignments, setTeacherAssignments] = useState<any[]>([]);
  const [courseStudents, setCourseStudents] = useState<Estudiante[]>([]);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [showDeceForm, setShowDeceForm] = useState(false);
  const [deceStudentId, setDeceStudentId] = useState("");
  const [deceAsunto, setDeceAsunto] = useState("");
  const [deceDetalle, setDeceDetalle] = useState("");
  const [sendingDece, setSendingDece] = useState(false);
  const [deceFeedback, setDeceFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [sentDeceMessages, setSentDeceMessages] = useState<MensajeDECEItem[]>([]);

  const loadSentMessages = useCallback(async (docenteId: string) => {
    if (!docenteId) return;
    try {
      const { data, error } = await (supabase as any)
        .from("mensajes_dece")
        .select("*")
        .eq("docente_id", docenteId)
        .order("created_at", { ascending: false })
        .limit(30);

      if (!error && Array.isArray(data)) {
        setSentDeceMessages(data as MensajeDECEItem[]);
      }
    } catch {
      setSentDeceMessages([]);
    }
  }, []);

  useEffect(() => {
    async function loadProfile() {
      setLoadingProfile(true);
      try {
        const scope = await getUserCourseScope();
        let authUserId = scope.profileId;
        let email = scope.email;

        try {
          const { data: authData } = await supabase.auth.getUser();
          if (authData?.user?.id) authUserId = authData.user.id;
          if (authData?.user?.email) email = authData.user.email;
        } catch {
        }

        const profile = await findPerfilUsuario(authUserId, email);
        if (profile) {
          setTeacherProfile(profile);
          const { data: assignData } = await supabase
            .from("docente_asignatura_curso")
            .select("*, curso:cursos(nombre), asignatura:asignaturas(nombre)")
            .eq("docente_id", profile.id);
          if (assignData) setTeacherAssignments(assignData);
          await loadSentMessages(profile.id);
        }

        if (scope.allowedCourseIds === null) {
          const { data: stData } = await supabase
            .from("estudiantes")
            .select("*")
            .eq("activo", true)
            .order("apellidos");
          if (stData) setCourseStudents(stData as unknown as Estudiante[]);
        } else if (scope.allowedCourseIds.length > 0) {
          const { data: stData } = await supabase
            .from("estudiantes")
            .select("*")
            .eq("activo", true)
            .in("curso_id", scope.allowedCourseIds)
            .order("apellidos");
          if (stData) setCourseStudents(stData as unknown as Estudiante[]);
        }
      } catch (err) {
        console.error("Error cargando perfil docente:", err);
      } finally {
        setLoadingProfile(false);
      }
    }
    loadProfile();
  }, [loadSentMessages]);

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);

    if (newPassword.length < 6) {
      setPasswordFeedback({
        type: "error",
        message: "La nueva contraseña debe tener al menos 6 caracteres.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: "error",
        message: "Las contraseñas no coinciden. Verifica ambos campos.",
      });
      return;
    }

    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        setPasswordFeedback({
          type: "error",
          message: error.message || "No se pudo actualizar la contraseña.",
        });
      } else {
        setPasswordFeedback({
          type: "success",
          message: "Tu contraseña se actualizó correctamente.",
        });
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch {
      setPasswordFeedback({
        type: "error",
        message: "Ocurrió un error inesperado al actualizar la contraseña.",
      });
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleSendDeceMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherProfile?.id) return;
    if (!deceAsunto.trim() || !deceDetalle.trim()) {
      setDeceFeedback({
        type: "error",
        message: "Completa el asunto y el detalle del informe.",
      });
      return;
    }

    setSendingDece(true);
    setDeceFeedback(null);

    try {
      const selectedSt = deceStudentId
        ? courseStudents.find((s) => s.id === deceStudentId)
        : null;

      const payload = {
        docente_id: teacherProfile.id,
        docente_nombre: teacherProfile.nombres_completos || "Docente",
        estudiante_id: selectedSt ? selectedSt.id : null,
        estudiante_nombre: selectedSt
          ? `${selectedSt.apellidos} ${selectedSt.nombres}`.trim()
          : null,
        curso_id: selectedSt ? selectedSt.curso_id : null,
        asunto: deceAsunto.trim(),
        detalle: deceDetalle.trim(),
        estado: "pendiente",
      };

      const { error } = await (supabase as any)
        .from("mensajes_dece")
        .insert([payload]);

      if (error) throw error;

      setDeceAsunto("");
      setDeceDetalle("");
      setDeceStudentId("");
      setShowDeceForm(false);
      setDeceFeedback({
        type: "success",
        message: "Informe enviado correctamente al DECE.",
      });
      await loadSentMessages(teacherProfile.id);
    } catch (err: any) {
      setDeceFeedback({
        type: "error",
        message:
          err?.message ||
          "No se pudo enviar el informe al DECE. Verifica la tabla public.mensajes_dece.",
      });
    } finally {
      setSendingDece(false);
    }
  };

  if (loadingProfile) {
    return (
      <div className="p-12 bg-white rounded-2xl border border-slate-200 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
        <span>Cargando perfil docente...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-700 text-white flex items-center justify-center font-black text-lg shrink-0 shadow-sm">
              <User className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-blue-100 text-blue-900 border border-blue-200 text-xs font-bold flex items-center gap-1.5">
                  <School className="w-3.5 h-3.5 text-blue-700" />
                  <span>Unidad Educativa &quot;Pichincha&quot;</span>
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold border border-emerald-200">
                  {teacherProfile?.activo !== false ? "Docente Activo" : "Inactivo"}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                {teacherProfile?.nombres_completos || "Docente Institucional"}
              </h1>

              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                {teacherProfile?.cargo || "Docente Titular"}
                {teacherProfile?.cedula ? ` • C.I.: ${teacherProfile.cedula}` : ""}
              </p>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1">
                <span className="flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-blue-700" />
                  {teacherProfile?.correo || "Sin correo"}
                </span>
                <span className="flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Zona 9 • Distrito 17D06 • AMIE: 17H01836
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  Jornada Matutina
                </span>
              </div>
            </div>
          </div>

          <Link
            href="/dashboard/teacher/planificaciones"
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold shrink-0"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Ir a Planificaciones Curriculares</span>
          </Link>
        </div>

        {teacherAssignments.length > 0 && (
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap gap-2">
            {teacherAssignments.map((a) => (
              <span
                key={a.id}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold border border-slate-200"
              >
                {a.curso?.nombre || "Curso"} • {a.asignatura?.nombre || "Asignatura"}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-100">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">
                Comunicación Directa con el DECE
              </h2>
              <p className="text-xs text-slate-500">
                Envía informes pedagógicos o novedades estudiantiles directamente al Departamento de Consejería Estudiantil.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowDeceForm((prev) => !prev);
              setDeceFeedback(null);
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold shadow-sm shrink-0"
          >
            {showDeceForm ? <X className="w-4 h-4" /> : <Send className="w-4 h-4" />}
            <span>
              {showDeceForm ? "Cerrar formulario" : "Mandar informe o mensaje al DECE"}
            </span>
          </button>
        </div>

        {deceFeedback && (
          <div
            className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-semibold ${
              deceFeedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {deceFeedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{deceFeedback.message}</span>
          </div>
        )}

        {showDeceForm && (
          <form
            onSubmit={handleSendDeceMessage}
            className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Estudiante (opcional):
                </label>
                <select
                  value={deceStudentId}
                  onChange={(e) => setDeceStudentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                >
                  <option value="">Consulta / Informe general del curso</option>
                  {courseStudents.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.apellidos} {st.nombres} ({st.cedula})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Asunto: *
                </label>
                <input
                  type="text"
                  required
                  value={deceAsunto}
                  onChange={(e) => setDeceAsunto(e.target.value)}
                  placeholder="Ej. Seguimiento de asistencia o novedad conductual"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Detalle del informe / mensaje: *
              </label>
              <textarea
                rows={3}
                required
                value={deceDetalle}
                onChange={(e) => setDeceDetalle(e.target.value)}
                placeholder="Describe brevemente la situación observada para revisión del DECE..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sendingDece}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:opacity-50"
              >
                {sendingDece ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{sendingDece ? "Enviando..." : "Enviar al DECE"}</span>
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Informes enviados al DECE ({sentDeceMessages.length})
          </h3>
          {sentDeceMessages.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              Aún no has enviado informes o mensajes al DECE.
            </p>
          ) : (
            <div className="space-y-2">
              {sentDeceMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {msg.asunto}
                      </span>
                      {msg.estudiante_nombre && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                          {msg.estudiante_nombre}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600">{msg.detalle}</p>
                    <span className="text-[10px] text-slate-400 block">
                      {new Date(msg.created_at).toLocaleString("es-EC")}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase self-start sm:self-center shrink-0 ${
                      msg.estado === "revisado"
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                        : "bg-amber-100 text-amber-800 border border-amber-200"
                    }`}
                  >
                    {msg.estado || "pendiente"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900">
              Seguridad de la Cuenta
            </h2>
            <p className="text-xs text-slate-500">
              Actualiza tu contraseña personal cuando lo desees (mínimo 6 caracteres).
            </p>
          </div>
        </div>

        <form onSubmit={handleUpdatePassword} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="new-password"
              className="block text-xs font-bold text-slate-700 mb-1"
            >
              Nueva contraseña
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="new-password"
                type={showNewPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={updatingPassword}
                placeholder="Mínimo 6 caracteres"
                className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 text-xs"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                {showNewPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="block text-xs font-bold text-slate-700 mb-1"
            >
              Confirmar nueva contraseña
            </label>
            <input
              id="confirm-password"
              type={showNewPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite la nueva contraseña"
              disabled={updatingPassword}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          {passwordFeedback && (
            <div
              className={`md:col-span-2 p-3 rounded-xl border flex items-center gap-2 text-xs font-semibold ${
                passwordFeedback.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-800"
              }`}
            >
              {passwordFeedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{passwordFeedback.message}</span>
            </div>
          )}

          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={updatingPassword}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold disabled:opacity-50"
            >
              {updatingPassword ? "Actualizando..." : "Actualizar contraseña"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
