"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { findPerfilUsuario, getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import { validateUploadFile } from "@/lib/formValidation";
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
  History,
  RefreshCw,
  Camera,
  Trash2,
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
  const [isDocenteRole, setIsDocenteRole] = useState(false);
  const [isDeceRole, setIsDeceRole] = useState(false);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditTableFilter, setAuditTableFilter] = useState("ALL");
  const [auditActionFilter, setAuditActionFilter] = useState("ALL");
  const [teacherAuthId, setTeacherAuthId] = useState<string>("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const [avatarFeedback, setAvatarFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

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

  const loadPersonalAuditLogs = useCallback(
    async (authId: string, profileId: string, correo: string) => {
      const filters: string[] = [];
      if (authId) filters.push(`usuario_id.eq.${authId}`);
      if (profileId && profileId !== authId) filters.push(`usuario_id.eq.${profileId}`);
      if (correo) filters.push(`usuario_correo.ilike.${correo}`);

      if (filters.length === 0) {
        setAuditLogs([]);
        return;
      }

      setAuditLoading(true);
      try {
        const { data, error } = await (supabase as any)
          .from("historial_auditoria")
          .select("*")
          .or(filters.join(","))
          .order("creado_en", { ascending: false })
          .limit(100);

        if (!error && Array.isArray(data)) {
          setAuditLogs(data);
        } else {
          setAuditLogs([]);
        }
      } catch {
        setAuditLogs([]);
      } finally {
        setAuditLoading(false);
      }
    },
    []
  );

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

        setTeacherAuthId(authUserId);
        const profile = await findPerfilUsuario(authUserId, email);
        const normRole = String(profile?.rol || scope.rol || "")
          .trim()
          .toLowerCase();
        const isDocente = normRole === "docente";
        const isDece = normRole === "dece";
        setIsDocenteRole(isDocente);
        setIsDeceRole(isDece);

        if (profile) {
          setTeacherProfile(profile);
          setAvatarUrl((profile as any).avatar_url || null);
          if (!isDece) {
            const { data: assignData } = await supabase
              .from("docente_asignatura_curso")
              .select("*, curso:cursos(nombre), asignatura:asignaturas(nombre)")
              .eq("docente_id", profile.id);
            if (assignData) setTeacherAssignments(assignData);
            await loadSentMessages(profile.id);
          } else {
            setTeacherAssignments([]);
          }
          if (isDocente) {
            await loadPersonalAuditLogs(
              authUserId,
              profile.id,
              profile.correo || email
            );
          }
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

    if (newPassword.trim().length < 6) {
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
        password: newPassword.trim(),
      });
      if (error) {
        setPasswordFeedback({
          type: "error",
          message: translateSupabaseError(error, "No se pudo actualizar la contraseña."),
        });
      } else {
        setPasswordFeedback({
          type: "success",
          message: "Tu contraseña se actualizó correctamente.",
        });
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch (err) {
      setPasswordFeedback({
        type: "error",
        message: translateSupabaseError(
          err,
          "Ocurrió un error inesperado al actualizar la contraseña."
        ),
      });
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleSendDeceMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherProfile?.id) return;
    if (!deceAsunto.trim()) {
      setDeceFeedback({
        type: "error",
        message: "El campo Asunto es obligatorio.",
      });
      return;
    }
    if (!deceDetalle.trim()) {
      setDeceFeedback({
        type: "error",
        message: "El campo Detalle del informe es obligatorio.",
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
        message: translateSupabaseError(
          err,
          "No se pudo enviar el informe al DECE."
        ),
      });
    } finally {
      setSendingDece(false);
    }
  };

  const getInitials = (name: string | undefined | null) => {
    if (!name) return "DC";
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const normRole = String(teacherProfile?.rol || "").trim().toLowerCase();
    if (!file || !teacherProfile?.id || normRole === "estudiante" || normRole === "familia") {
      return;
    }

    setAvatarFeedback(null);
    const fileError = validateUploadFile(file, [".jpg", ".jpeg", ".png", ".webp"], 5);
    if (fileError) {
      setAvatarFeedback({
        type: "error",
        message: fileError,
      });
      return;
    }
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const allowedExts = ["jpg", "jpeg", "png", "webp"];

    setUploadingAvatar(true);
    try {
      const safeExt = ext === "jpeg" ? "jpg" : allowedExts.includes(ext) ? ext : "png";
      const ownerId = teacherAuthId || teacherProfile.id;
      const filePath = `${ownerId}/avatar.${safeExt}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, file, {
          contentType: file.type || undefined,
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage
        .from("avatars")
        .getPublicUrl(filePath);

      const finalUrl = `${publicData.publicUrl}?t=${Date.now()}`;

      const { error: updateError } = await (supabase as any)
        .from("perfiles_usuarios")
        .update({ avatar_url: finalUrl })
        .eq("id", teacherProfile.id);

      if (updateError) throw updateError;

      setAvatarUrl(finalUrl);
      setTeacherProfile((prev: any) =>
        prev ? { ...prev, avatar_url: finalUrl } : prev
      );
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("perfil-avatar-updated"));
      }
      setAvatarFeedback({
        type: "success",
        message: "Foto de perfil actualizada correctamente.",
      });
    } catch (err: any) {
      setAvatarFeedback({
        type: "error",
        message: translateSupabaseError(err, "No se pudo subir la foto de perfil."),
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    const normRole = String(teacherProfile?.rol || "").trim().toLowerCase();
    if (!teacherProfile?.id || normRole === "estudiante" || normRole === "familia") return;
    setUploadingAvatar(true);
    setAvatarFeedback(null);
    try {
      const folderIds = Array.from(
        new Set([teacherAuthId, teacherProfile.id].filter(Boolean))
      );

      for (const folderId of folderIds) {
        const { data: listedFiles } = await supabase.storage
          .from("avatars")
          .list(folderId);

        if (listedFiles && listedFiles.length > 0) {
          const paths = listedFiles
            .filter((f) => Boolean(f.name))
            .map((f) => `${folderId}/${f.name}`);
          if (paths.length > 0) {
            await supabase.storage.from("avatars").remove(paths);
          }
        }
      }

      const { error } = await (supabase as any)
        .from("perfiles_usuarios")
        .update({ avatar_url: null })
        .eq("id", teacherProfile.id);
      if (error) throw error;

      setAvatarUrl(null);
      setConfirmRemoveAvatar(false);
      setTeacherProfile((prev: any) =>
        prev ? { ...prev, avatar_url: null } : prev
      );
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("perfil-avatar-updated"));
      }
      setAvatarFeedback({
        type: "success",
        message: "Foto de perfil eliminada correctamente.",
      });
    } catch (err: any) {
      setAvatarFeedback({
        type: "error",
        message: translateSupabaseError(err, "No se pudo eliminar la foto de perfil."),
      });
    } finally {
      setUploadingAvatar(false);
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
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="flex flex-col items-center sm:items-start gap-2 shrink-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={teacherProfile?.nombres_completos || "Foto de perfil"}
                  className="w-16 h-16 rounded-full object-cover border-2 border-blue-200 shadow-sm"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-blue-700 text-white flex items-center justify-center font-black text-lg shadow-sm">
                  {getInitials(teacherProfile?.nombres_completos)}
                </div>
              )}

              {teacherProfile?.id && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-300 border border-slate-200 dark:border-slate-700 text-[11px] font-bold transition-colors">
                    <Camera className="w-3 h-3" />
                    <span>{uploadingAvatar ? "Subiendo..." : avatarUrl ? "Cambiar foto" : "Subir foto"}</span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      onChange={handleAvatarUpload}
                      disabled={uploadingAvatar}
                      className="hidden"
                    />
                  </label>
                  {avatarUrl && !confirmRemoveAvatar && (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveAvatar(true)}
                      disabled={uploadingAvatar}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF2F2] dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-[#B91C1C] dark:text-rose-300 border border-[#FECACA] dark:border-rose-500/30 text-[11px] font-bold transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Eliminar foto</span>
                    </button>
                  )}
                  {avatarUrl && confirmRemoveAvatar && (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        disabled={uploadingAvatar}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#B91C1C] hover:bg-red-800 text-white text-[11px] font-bold transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{uploadingAvatar ? "Eliminando..." : "Confirmar"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveAvatar(false)}
                        disabled={uploadingAvatar}
                        className="inline-flex items-center px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors disabled:opacity-50"
                      >
                        <span>Cancelar</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
              {avatarFeedback && (
                <p
                  className={`text-[11px] font-semibold ${
                    avatarFeedback.type === "success" ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {avatarFeedback.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-blue-100 text-blue-900 border border-blue-200 text-xs font-bold flex items-center gap-1.5">
                  <School className="w-3.5 h-3.5 text-blue-700" />
                  <span>Unidad Educativa &quot;Pichincha&quot;</span>
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold border border-emerald-200 dark:border-emerald-500/30">
                  {teacherProfile?.activo !== false
                    ? isDocenteRole
                      ? "Docente Activo"
                      : "Cuenta Activa"
                    : "Inactivo"}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                {teacherProfile?.nombres_completos || "Docente Institucional"}
              </h1>

              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                {teacherProfile?.cargo || (isDeceRole ? "Encargada DECE" : "Docente Titular")}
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

          {isDeceRole ? (
            <Link
              href="/dashboard/dece/messages"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 text-xs font-bold shrink-0"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Ir a Mensajería DECE</span>
            </Link>
          ) : (
            <Link
              href="/dashboard/teacher/planificaciones"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold shrink-0"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Ir a Planificaciones Curriculares</span>
            </Link>
          )}
        </div>

        {!isDeceRole && teacherAssignments.length > 0 && (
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

      {!isDeceRole && (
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
      )}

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

      {isDocenteRole && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-700 shrink-0">
                <History className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  Mi Historial de Actividad
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registro personal de tus últimos 100 cambios en notas, asistencia, planificaciones y alertas.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={auditTableFilter}
                onChange={(e) => setAuditTableFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Todos los módulos</option>
                <option value="calificaciones">Notas</option>
                <option value="asistencias">Asistencia</option>
                <option value="planificaciones">Planificaciones</option>
                <option value="alertas_dece">Alertas DECE</option>
              </select>

              <select
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Todas las acciones</option>
                <option value="INSERT">Creado</option>
                <option value="UPDATE">Editado</option>
                <option value="DELETE">Eliminado</option>
              </select>

              <button
                type="button"
                onClick={() =>
                  loadPersonalAuditLogs(
                    teacherAuthId,
                    teacherProfile?.id || "",
                    teacherProfile?.correo || ""
                  )
                }
                disabled={auditLoading}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${auditLoading ? "animate-spin" : ""}`}
                />
                <span>Actualizar</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 overflow-hidden">
            {auditLoading ? (
              <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                <span>Cargando tu historial de actividad...</span>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                      <th className="py-3 px-4">Fecha y Hora</th>
                      <th className="py-3 px-4">Módulo / Tabla</th>
                      <th className="py-3 px-4 text-center">Acción</th>
                      <th className="py-3 px-4">Detalle del cambio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(() => {
                      const filtered = auditLogs.filter((row) => {
                        const tableName = String(
                          row.tabla_afectada || row.tabla || ""
                        ).toLowerCase();
                        const okTable =
                          auditTableFilter === "ALL" ||
                          tableName === auditTableFilter;

                        const actionVal = String(row.accion || "").toUpperCase();
                        const okAction =
                          auditActionFilter === "ALL" ||
                          actionVal === auditActionFilter;

                        return okTable && okAction;
                      });

                      if (filtered.length === 0) {
                        return (
                          <tr>
                            <td
                              colSpan={4}
                              className="py-10 px-4 text-center text-xs text-slate-500"
                            >
                              Sin registros de actividad para los filtros seleccionados.
                            </td>
                          </tr>
                        );
                      }

                      const formatModuleLabel = (rawTable: string) => {
                        const key = rawTable.toLowerCase();
                        if (key === "calificaciones") return "Notas";
                        if (key === "asistencias") return "Asistencia";
                        if (key === "planificaciones") return "Planificaciones";
                        if (key === "alertas_dece") return "Alertas DECE";
                        if (key === "mensajes_dece") return "Mensajes DECE";
                        if (key === "horarios") return "Horarios";
                        return rawTable || "General";
                      };

                      const formatActionBadge = (rawAction: string) => {
                        const act = rawAction.toUpperCase();
                        if (act === "INSERT") {
                          return {
                            label: "Creado",
                            cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
                          };
                        }
                        if (act === "DELETE") {
                          return {
                            label: "Eliminado",
                            cls: "bg-rose-50 text-rose-700 border-rose-200",
                          };
                        }
                        return {
                          label: "Editado",
                          cls: "bg-amber-50 text-amber-800 border-amber-200",
                        };
                      };

                      const formatSnapshot = (obj: any) => {
                        if (!obj || typeof obj !== "object") return "—";
                        const entries = Object.entries(obj).filter(
                          ([k]) =>
                            ![
                              "id",
                              "created_at",
                              "updated_at",
                              "acta_datos",
                            ].includes(k)
                        );
                        if (entries.length === 0) return "—";
                        return entries
                          .slice(0, 6)
                          .map(([k, v]) => `${k}: ${v === null ? "null" : String(v)}`)
                          .join(" • ");
                      };

                      return filtered.map((row) => {
                        const timestamp = row.creado_en || row.created_at;
                        const tableName = String(row.tabla_afectada || row.tabla || "");
                        const actionInfo = formatActionBadge(String(row.accion || "UPDATE"));

                        return (
                          <tr key={row.id} className="hover:bg-slate-50 align-top">
                            <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                              {timestamp
                                ? new Date(timestamp).toLocaleString("es-EC")
                                : "—"}
                            </td>
                            <td className="py-3 px-4 font-bold text-slate-800 whitespace-nowrap">
                              {formatModuleLabel(tableName)}
                            </td>
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${actionInfo.cls}`}
                              >
                                {actionInfo.label}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-[11px] text-slate-600 space-y-1 max-w-md">
                              {row.datos_anteriores && (
                                <p className="text-rose-700 break-words">
                                  <span className="font-bold">Anterior:</span>{" "}
                                  {formatSnapshot(row.datos_anteriores)}
                                </p>
                              )}
                              {row.datos_nuevos && (
                                <p className="text-emerald-700 break-words">
                                  <span className="font-bold">Nuevo:</span>{" "}
                                  {formatSnapshot(row.datos_nuevos)}
                                </p>
                              )}
                              {!row.datos_anteriores && !row.datos_nuevos && (
                                <span>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
