"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { findPerfilUsuario, getUserCourseScope } from "@/lib/roleScope";
import { useToast } from "@/components/dashboard/ToastContext";
import { translateSupabaseError } from "@/lib/errorMessages";
import { useActiveSeasonalTheme } from "@/components/SeasonalThemeOverlay";
import {
  ChristmasGarlandHeader,
  HollyCornerBadge,
  SantaHatBadge,
} from "@/components/SantaHatBadge";
import { ClassStartMonitor } from "@/components/dashboard/ClassStartMonitor";
import {
  Menu,
  Bell,
  Clock,
  MoreVertical,
  User,
  Sun,
  Moon,
  LogOut,
  Check,
  Send,
  X,
  Loader2,
  KeyRound,
} from "lucide-react";

function getInitials(name: string | undefined | null): string {
  if (!name) return "DOC";
  const clean = name.replace(/^(msc\.|lic\.|ing\.|lcda\.|dr\.|dra\.|prof\.)\s+/i, "").trim();
  const parts = clean.split(" ").filter(Boolean);
  if (parts.length === 0) return "DOC";
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface NotificacionItem {
  id: string;
  remitente_nombre: string;
  destinatario_id: string | null;
  audiencia?: "docentes" | "estudiantes" | string | null;
  estudiante_id?: string | null;
  titulo: string;
  mensaje: string;
  leido: boolean;
  created_at: string;
  source?: "notificaciones" | "dece_mensajes";
  formato_url?: string | null;
  formato_nombre?: string | null;
}

interface TeacherOption {
  id: string;
  nombres_completos: string;
}

interface StudentNotifOption {
  id: string;
  nombres: string;
  apellidos: string;
  curso_id: string;
  auth_user_id?: string | null;
}

interface DashboardHeaderProps {
  onToggleMobileMenu: () => void;
}

export function DashboardHeader({ onToggleMobileMenu }: DashboardHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const seasonalTheme = useActiveSeasonalTheme();
  const isChristmas = seasonalTheme === "navidad";

  const [currentTime, setCurrentTime] = useState<string>("");
  const [currentDate, setCurrentDate] = useState<string>("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [isDark, setIsDark] = useState(false);

  const [activeUser, setActiveUser] = useState<{
    id: string;
    name: string;
    role: string;
    email: string;
    avatarUrl?: string | null;
  }>({
    id: "",
    name: "Docente Titular",
    role: "DOCENTE",
    email: "",
    avatarUrl: null,
  });

  const [notifications, setNotifications] = useState<NotificacionItem[]>([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [showSendForm, setShowSendForm] = useState(false);
  const [teachersList, setTeachersList] = useState<TeacherOption[]>([]);
  const [studentsList, setStudentsList] = useState<StudentNotifOption[]>([]);
  const [sendAudience, setSendAudience] = useState<"docentes" | "estudiantes">("docentes");
  const [sendDestId, setSendDestId] = useState<string>("");
  const [sendStudentId, setSendStudentId] = useState<string>("");
  const [sendTitle, setSendTitle] = useState<string>("");
  const [sendMsg, setSendMsg] = useState<string>("");
  const [isSendingNotif, setIsSendingNotif] = useState(false);

  // Modal cambio de contraseña (para estudiantes/usuarios)
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Inicializar tema desde localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = localStorage.getItem("theme");
    const darkActive = saved === "dark";
    setIsDark(darkActive);
    document.documentElement.classList.toggle("dark", darkActive);
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (typeof window !== "undefined") {
      localStorage.setItem("theme", nextDark ? "dark" : "light");
      document.documentElement.classList.toggle("dark", nextDark);
    }
    showToast(nextDark ? "Modo oscuro activado" : "Modo claro activado", "info");
  };

  // Cerrar menús al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const fetchNotifications = useCallback(
    async (userId: string, roleStr: string) => {
      if (!userId) return;
      setLoadingNotifs(true);
      const rNorm = roleStr.trim().toLowerCase();
      try {
        let query = (supabase as any)
          .from("notificaciones")
          .select(
            "id, remitente_nombre, destinatario_id, audiencia, estudiante_id, titulo, mensaje, leido, created_at"
          )
          .order("created_at", { ascending: false })
          .limit(30);

        if (rNorm === "estudiante" || rNorm === "familia") {
          query = query
            .eq("audiencia", "estudiantes")
            .or(`estudiante_id.eq.${userId},estudiante_id.is.null`);
        } else if (rNorm === "docente") {
          query = query
            .or("audiencia.eq.docentes,audiencia.is.null")
            .or(`destinatario_id.eq.${userId},destinatario_id.is.null`);
        }

        const { data, error } = await query;
        const baseNotifs: NotificacionItem[] =
          !error && Array.isArray(data) ? (data as NotificacionItem[]) : [];

        if (rNorm === "docente") {
          const { data: deceData, error: deceErr } = await (supabase as any)
            .from("dece_mensajes")
            .select("id, remitente_nombre, asunto, mensaje, prioridad, formato_url, formato_nombre, leido, created_at")
            .eq("tipo_destinatario", "docente")
            .eq("destinatario_id", userId)
            .order("created_at", { ascending: false })
            .limit(20);

          if (!deceErr && Array.isArray(deceData)) {
            const mappedDece: NotificacionItem[] = deceData.map((m: any) => ({
              id: `dece-${m.id}`,
              remitente_nombre: `${m.remitente_nombre || "DECE"} (${m.prioridad || "DECE"})`,
              destinatario_id: userId,
              titulo: `[DECE] ${m.asunto}`,
              mensaje: m.mensaje,
              leido: Boolean(m.leido),
              created_at: m.created_at,
              source: "dece_mensajes",
              formato_url: m.formato_url || null,
              formato_nombre: m.formato_nombre || null,
            }));
            const merged = [...mappedDece, ...baseNotifs].sort(
              (a, b) =>
                new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            );
            setNotifications(merged);
            return;
          }
        }

        setNotifications(baseNotifs);
      } catch {
        // ignore if table not yet created
      } finally {
        setLoadingNotifs(false);
      }
    },
    []
  );

  useEffect(() => {
    async function loadActiveUser() {
      let authUserId = "";
      let email = "";
      let authMetaRole = "";
      let authMetaName = "";
      try {
        const { data } = await supabase.auth.getUser();
        if (data?.user?.id) authUserId = data.user.id;
        if (data?.user?.email) email = data.user.email;
        authMetaRole = String(data?.user?.user_metadata?.rol || "")
          .trim()
          .toLowerCase();
        authMetaName = String(
          data?.user?.user_metadata?.nombres_completos || ""
        ).trim();
      } catch {}

      // 1. Verificar si es cuenta de Estudiante/Familia
      if (authUserId) {
        const { data: stRow } = await supabase
          .from("estudiantes")
          .select("id, cedula, nombres, apellidos, nombres_completos")
          .eq("auth_user_id", authUserId)
          .maybeSingle();

        if (
          stRow ||
          authMetaRole === "estudiante" ||
          authMetaRole === "familia"
        ) {
          const st: any = stRow;
          const stName =
            st?.nombres_completos ||
            `${st?.apellidos || ""} ${st?.nombres || ""}`.trim() ||
            authMetaName ||
            "Estudiante";
          const stId = st?.id || authUserId;
          setActiveUser({
            id: stId,
            name: stName,
            role: "ESTUDIANTE",
            email: email || `${st?.cedula || ""}@estudiantes.pichincha.edu.ec`,
          });
          fetchNotifications(stId, "estudiante");
          return;
        }
      }

      if (!email && typeof window !== "undefined") {
        email =
          sessionStorage.getItem("escuela_user_email") ||
          localStorage.getItem("escuela_user_email") ||
          "";
        const storedName =
          sessionStorage.getItem("escuela_user_name") ||
          localStorage.getItem("escuela_user_name");
        const storedRole =
          sessionStorage.getItem("escuela_user_role") ||
          localStorage.getItem("escuela_user_role");
        if (storedName) {
          setActiveUser((prev) => ({
            ...prev,
            name: storedName,
            role: storedRole || "DOCENTE",
            email,
          }));
        }
      }

      if (authUserId || email) {
        try {
          const profile = await findPerfilUsuario(authUserId, email);

          if (profile) {
            const uId = profile.id || "";
            const uRole = profile.rol || "DOCENTE";
            setActiveUser({
              id: uId,
              name: profile.nombres_completos || "Docente Titular",
              role: uRole,
              email: profile.correo || "",
              avatarUrl: (profile as any).avatar_url || null,
            });
            if (uId) {
              fetchNotifications(uId, uRole);
            }
            const rNorm = uRole.trim().toLowerCase();
            if (rNorm === "docente") {
              setSendAudience("estudiantes");
            }
            if (
              rNorm === "admin" ||
              rNorm === "directora" ||
              rNorm === "rectorado" ||
              rNorm === "dece"
            ) {
              const [{ data: tData }, { data: stData }] = await Promise.all([
                supabase
                  .from("perfiles_usuarios")
                  .select("id, nombres_completos")
                  .eq("rol", "docente")
                  .eq("activo", true)
                  .order("nombres_completos"),
                supabase
                  .from("estudiantes")
                  .select("id, nombres, apellidos, curso_id, auth_user_id")
                  .eq("activo", true)
                  .order("apellidos"),
              ]);
              if (tData) setTeachersList(tData as unknown as TeacherOption[]);
              if (stData) setStudentsList(stData as unknown as StudentNotifOption[]);
            } else if (rNorm === "docente") {
              const scope = await getUserCourseScope();
              if (scope.allowedCourseIds && scope.allowedCourseIds.length > 0) {
                const { data: stData } = await supabase
                  .from("estudiantes")
                  .select("id, nombres, apellidos, curso_id, auth_user_id")
                  .eq("activo", true)
                  .in("curso_id", scope.allowedCourseIds)
                  .order("apellidos");
                if (stData) setStudentsList(stData as unknown as StudentNotifOption[]);
              } else {
                setStudentsList([]);
              }
            }
          }
        } catch {}
      }
    }

    loadActiveUser();
    if (typeof window !== "undefined") {
      window.addEventListener("perfil-avatar-updated", loadActiveUser);
      return () => window.removeEventListener("perfil-avatar-updated", loadActiveUser);
    }
  }, [pathname, fetchNotifications]);

  // Reloj sin segundos (hora, minutos y AM/PM)
  useEffect(() => {
    const updateDateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString("es-EC", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })
      );
      setCurrentDate(
        now.toLocaleDateString("es-EC", {
          weekday: "short",
          day: "numeric",
          month: "short",
        })
      );
    };

    updateDateTime();
    const interval = setInterval(updateDateTime, 15000);
    return () => clearInterval(interval);
  }, []);

  const handleMarkAsRead = async (notif: NotificacionItem) => {
    if (notif.leido) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, leido: true } : n))
    );
    try {
      if (notif.source === "dece_mensajes" || notif.id.startsWith("dece-")) {
        const realId = notif.id.replace(/^dece-/, "");
        await (supabase as any)
          .from("dece_mensajes")
          .update({ leido: true, estado: "Leído" })
          .eq("id", realId);
      } else {
        await (supabase as any)
          .from("notificaciones")
          .update({ leido: true })
          .eq("id", notif.id);
      }
    } catch {}
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendTitle.trim()) {
      showToast("El campo Título del aviso es obligatorio.", "error");
      return;
    }
    if (!sendMsg.trim()) {
      showToast("El campo Mensaje del aviso es obligatorio.", "error");
      return;
    }
    setIsSendingNotif(true);
    try {
      const selectedStudentObj =
        sendAudience === "estudiantes" && sendStudentId
          ? studentsList.find((s) => s.id === sendStudentId)
          : null;

      const payload: Record<string, any> = {
        remitente_nombre: activeUser.name,
        audiencia: sendAudience,
        destinatario_id:
          sendAudience === "docentes"
            ? sendDestId || null
            : selectedStudentObj?.auth_user_id || null,
        estudiante_id:
          sendAudience === "estudiantes" ? sendStudentId || null : null,
        titulo: sendTitle.trim(),
        mensaje: sendMsg.trim(),
        leido: false,
      };

      const { error } = await (supabase as any)
        .from("notificaciones")
        .insert(payload);

      if (!error) {
        setSendTitle("");
        setSendMsg("");
        setSendDestId("");
        setSendStudentId("");
        setShowSendForm(false);
        showToast("Aviso publicado correctamente", "success");
        if (activeUser.id) {
          await fetchNotifications(activeUser.id, activeUser.role);
        }
      } else {
        showToast(
          translateSupabaseError(error, "No se pudo publicar el aviso."),
          "error"
        );
      }
    } catch (err) {
      showToast(translateSupabaseError(err, "Error al enviar notificación."), "error");
    } finally {
      setIsSendingNotif(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isStudent) {
      showToast("Los estudiantes no pueden modificar su contraseña.", "error");
      return;
    }
    if (newPassword.trim().length < 6) {
      showToast("La contraseña debe tener al menos 6 caracteres.", "error");
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast("Las contraseñas no coinciden.", "error");
      return;
    }
    setChangingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword.trim(),
      });
      if (error) throw error;
      showToast("Contraseña actualizada correctamente", "success");
      setNewPassword("");
      setConfirmPassword("");
      setShowPasswordModal(false);
    } catch (err: any) {
      showToast(err?.message || "No se pudo cambiar la contraseña.", "error");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {}
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("escuela_user_role");
      sessionStorage.removeItem("escuela_user_name");
      sessionStorage.removeItem("escuela_user_email");
      localStorage.removeItem("escuela_user_role");
      localStorage.removeItem("escuela_user_name");
      localStorage.removeItem("escuela_user_email");
    }
    setShowUserMenu(false);
    showToast("Sesión cerrada correctamente", "info");
    router.push("/");
  };

  const unreadCount = notifications.filter((n) => !n.leido).length;
  const normalizedRole = activeUser.role.trim().toLowerCase();
  const isStudent = normalizedRole === "estudiante" || normalizedRole === "familia";
  const isDirective =
    normalizedRole === "admin" ||
    normalizedRole === "directora" ||
    normalizedRole === "rectorado";
  const canSendNotifications =
    isDirective || normalizedRole === "docente" || normalizedRole === "dece";

  const getPageTitle = () => {
    if (pathname.includes("/dece/vulnerabilidad")) {
      return "DECE • Casos de Vulnerabilidad (Confidencial)";
    }
    if (pathname.includes("/dece/students")) return "DECE • Nómina General de Estudiantes";
    if (pathname.includes("/dece/files")) return "DECE • Archivos y Fichas Institucionales";
    if (pathname.includes("/dece/messages") || pathname.includes("/dece/mensajes")) {
      return "DECE • Mensajería a Docentes y Familias";
    }
    if (pathname.includes("/dece/profile")) return "DECE • Mi Perfil";
    if (pathname.includes("/dece/formatos")) return "DECE • Formatos y Documentos Institucionales";
    if (pathname.includes("/dece")) return "Departamento de Consejería Estudiantil (DECE)";
    if (pathname.includes("/admin/drive")) return "Repositorio Drive Institucional • Carpetas y Formatos";
    if (pathname.includes("/admin/students")) return "Gestión de Estudiantes • Nómina & Carnets QR";
    if (pathname.includes("/admin/settings")) return "Administración Institucional • Nómina, Cronograma & Métricas";
    if (pathname === "/dashboard/admin") return "Dashboard de Analítica Directiva • Rectorado Institucional";
    if (pathname.includes("/teacher/grades")) return "Registro de Calificaciones Trimestrales • Sistema 70/10/20 MINEDEC";
    if (pathname.includes("/teacher/profile")) return "Perfil Docente • Planificaciones Curriculares & Recursos";
    if (pathname.includes("/teacher/attendance")) return "Módulo de Asistencia Híbrida • QR Dinámico & Respaldo Manual";
    if (pathname.includes("/teacher/planificaciones")) return "Planificaciones Curriculares por Semana";
    if (pathname.includes("/horarios")) return "Horarios de Clases • Jornada Escolar";
    if (pathname.includes("/teacher")) return "Registro de Calificaciones Trimestrales & Asistencia QR";
    if (pathname.includes("/analytics")) return "Rectorado: Analítica Institucional & Prevención de Deserción";
    if (pathname.includes("/student")) return "Portal de Familias • Consulta de Libretas y Tareas";
    return "Panel General de Gestión Escolar • Escuela Pichincha";
  };

  return (
    <header
      className={`sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 relative ${
        isChristmas
          ? "pt-5 pb-3 flex flex-col gap-2"
          : "h-20 flex items-center justify-between"
      }`}
    >
      {isChristmas ? (
        <ChristmasGarlandHeader />
      ) : (
        <div className="absolute top-0 left-0 right-0 h-[3px] crest-accent-bar print:hidden" />
      )}

      {isChristmas && (
        <div className="w-full flex justify-center print:hidden">
          <div className="relative inline-flex items-center gap-1.5 px-3.5 py-0.5 rounded-full bg-[#2E614B] text-white border border-[#F59E0B] text-[10px] font-bold tracking-wide shadow-xs">
            <span>Felices Fiestas • Unidad Educativa Pichincha</span>
            <HollyCornerBadge className="w-4 h-4 -mr-1 shrink-0" />
          </div>
        </div>
      )}

      <div className="w-full flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {!isStudent && (
            <button
              onClick={onToggleMobileMenu}
              aria-label="Abrir menú"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 md:hidden shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          <div className="relative shrink-0">
            <img
              src="/logos/escudo-pichincha.png"
              alt='Escudo Unidad Educativa "Pichincha"'
              className="h-9 w-9 object-contain shrink-0"
            />
            {isChristmas && <SantaHatBadge />}
          </div>

          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2 text-[11px] text-slate-400 font-bold uppercase tracking-wider truncate">
              <span>Unidad Educativa &quot;Pichincha&quot;</span>
              <span>/</span>
              <span className="text-blue-700 font-bold">Lloa</span>
            </div>
            <h2 className="text-xs sm:text-sm lg:text-base font-extrabold text-slate-900 tracking-tight truncate">
              {getPageTitle()}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <ClassStartMonitor isDocente={normalizedRole === "docente"} />
          {isDirective && (
          <div className="hidden lg:flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200 text-xs">
            <span className="text-[10px] text-slate-500 font-bold uppercase px-2">
              Ver como:
            </span>
            <button
              onClick={() => router.push("/dashboard/teacher")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                pathname.includes("/teacher")
                  ? "bg-blue-700 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Docente
            </button>
            <button
              onClick={() => router.push("/dashboard/analytics")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                pathname.includes("/analytics")
                  ? "bg-blue-700 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Rectorado
            </button>
            <button
              onClick={() => router.push("/dashboard/student")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                pathname.includes("/student")
                  ? "bg-blue-700 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Familia
            </button>
          </div>
        )}

        {!isStudent && (
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-[#E2E8F0] text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 shadow-xs">
            <Clock className="w-3.5 h-3.5 text-[#103B8C] shrink-0" />
            <span>{currentTime || "08:15 a. m."}</span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-700">{currentDate}</span>
          </div>
        )}

        {/* Notifications Bell (conectada a public.notificaciones y dece_mensajes) */}
        {normalizedRole === "docente" &&
          notifications.filter((n) => !n.leido && (n.source === "dece_mensajes" || n.id.startsWith("dece-"))).length > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowNotifications(true);
                setShowUserMenu(false);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 transition-colors"
            >
              <span>Mensajes DECE</span>
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                {notifications.filter((n) => !n.leido && (n.source === "dece_mensajes" || n.id.startsWith("dece-"))).length}
              </span>
            </button>
          )}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => {
              setShowNotifications((prev) => !prev);
              setShowUserMenu(false);
            }}
            className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200 relative transition-colors"
            title="Notificaciones"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-sm">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white border border-slate-200 p-4 shadow-xl z-50 animate-fadeIn">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <span className="text-xs font-black text-slate-900 block">
                    Avisos del Plantel
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {unreadCount > 0
                      ? `${unreadCount} sin leer`
                      : "Todas leídas"}
                  </span>
                </div>

                {canSendNotifications && (
                  <button
                    onClick={() => setShowSendForm((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold transition-colors"
                  >
                    {showSendForm ? <X className="w-3 h-3" /> : <Send className="w-3 h-3" />}
                    <span>{showSendForm ? "Cerrar" : "Enviar aviso"}</span>
                  </button>
                )}
              </div>

              {showSendForm && canSendNotifications && (
                <form
                  onSubmit={handleSendNotification}
                  className="my-3 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                >
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Audiencia:
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSendAudience("docentes");
                          setSendStudentId("");
                        }}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-all ${
                          sendAudience === "docentes"
                            ? "bg-blue-700 text-white border-blue-700"
                            : "bg-white text-slate-700 border-slate-300"
                        }`}
                      >
                        Docentes
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSendAudience("estudiantes");
                          setSendDestId("");
                        }}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-all ${
                          sendAudience === "estudiantes"
                            ? "bg-blue-700 text-white border-blue-700"
                            : "bg-white text-slate-700 border-slate-300"
                        }`}
                      >
                        Estudiantes / Familias
                      </button>
                    </div>
                  </div>

                  {sendAudience === "docentes" ? (
                    <select
                      value={sendDestId}
                      onChange={(e) => setSendDestId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                    >
                      <option value="">Todos los docentes (Aviso general)</option>
                      {teachersList.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nombres_completos}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={sendStudentId}
                      onChange={(e) => setSendStudentId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                    >
                      <option value="">Todos los estudiantes (General)</option>
                      {studentsList.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.apellidos} {st.nombres}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    value={sendTitle}
                    onChange={(e) => setSendTitle(e.target.value)}
                    placeholder="Título del aviso..."
                    required
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
                  />
                  <textarea
                    rows={2}
                    value={sendMsg}
                    onChange={(e) => setSendMsg(e.target.value)}
                    placeholder="Mensaje..."
                    required
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
                  />
                  <button
                    type="submit"
                    disabled={isSendingNotif}
                    className="w-full py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isSendingNotif ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Publicar Notificación</span>
                  </button>
                </form>
              )}

              <div className="py-2 space-y-2 max-h-80 overflow-y-auto pr-1 text-xs">
                {loadingNotifs ? (
                  <div className="py-6 text-center text-slate-400 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <span>Cargando avisos...</span>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="py-6 text-center text-slate-400 text-[11px]">
                    No tienes notificaciones registradas.
                  </div>
                ) : (
                  notifications.map((notif) => (
                    <div
                      key={notif.id}
                      onClick={() => handleMarkAsRead(notif)}
                      className={`p-3 rounded-xl border transition-all ${
                        notif.leido
                          ? "bg-slate-50 border-slate-200 text-slate-700"
                          : "bg-blue-50/80 border-blue-200 text-slate-900 cursor-pointer hover:border-blue-400"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-[11px] text-blue-800 truncate">
                          {notif.remitente_nombre || "Dirección Institucional"}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase shrink-0 ${
                            notif.leido
                              ? "bg-slate-200 text-slate-600"
                              : "bg-rose-100 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {notif.leido ? "Leído" : "No leído"}
                        </span>
                      </div>

                      <span className="font-black block text-xs text-slate-900">
                        {notif.titulo}
                      </span>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                        {notif.mensaje}
                      </p>

                      {notif.formato_url && (
                        <a
                          href={notif.formato_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 mt-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-500/30 text-[10px] font-bold text-blue-700 dark:text-blue-300 hover:underline"
                        >
                          <span>Descargar {notif.formato_nombre || "ficha adjunta"}</span>
                        </a>
                      )}

                      <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-slate-200/60 text-[10px] text-slate-400">
                        <span>
                          {new Date(notif.created_at).toLocaleString("es-EC", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {!notif.leido && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkAsRead(notif);
                            }}
                            className="inline-flex items-center gap-1 text-blue-700 font-bold hover:underline"
                          >
                            <Check className="w-3 h-3" />
                            <span>Marcar como leída</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Dynamic User Profile & Dropdown Menu */}
        <div className="relative pl-2 border-l border-slate-200" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => {
              setShowUserMenu((prev) => !prev);
              setShowNotifications(false);
            }}
            className="flex items-center gap-2.5 p-1 rounded-xl hover:bg-slate-100 transition-colors text-left"
            title={`${activeUser.name} (${activeUser.email || activeUser.role})`}
          >
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-bold text-slate-800 leading-tight">
                {activeUser.name}
              </span>
              <span className="text-[10px] text-blue-700 font-bold uppercase tracking-wider">
                {activeUser.role}
              </span>
            </div>
            <div className="relative shrink-0">
              {activeUser.avatarUrl ? (
                <img
                  src={activeUser.avatarUrl}
                  alt={activeUser.name}
                  className="w-9 h-9 rounded-full object-cover border border-slate-200 shadow-sm shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-[#103B8C] text-white font-bold text-xs flex items-center justify-center shadow-sm select-none">
                  {getInitials(activeUser.name)}
                </div>
              )}
              {isChristmas && <SantaHatBadge />}
            </div>
            <MoreVertical className="w-4 h-4 text-slate-500" />
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white border border-slate-200 p-2 shadow-xl z-50 animate-fadeIn text-xs">
              <div className="px-3 py-2 border-b border-slate-100 mb-1">
                <span className="font-bold text-slate-900 block truncate">
                  {activeUser.name}
                </span>
                <span className="text-[10px] text-slate-500 block truncate">
                  {activeUser.email || activeUser.role}
                </span>
              </div>

              {!isStudent && (
                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    router.push(
                      normalizedRole === "dece"
                        ? "/dashboard/dece/profile"
                        : "/dashboard/teacher/profile"
                    );
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 font-semibold transition-colors"
                >
                  <User className="w-4 h-4 text-blue-600" />
                  <span>Ver mi perfil</span>
                </button>
              )}

              {!isStudent && (
                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    setShowPasswordModal(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 font-semibold transition-colors"
                >
                  <KeyRound className="w-4 h-4 text-amber-600" />
                  <span>Cambiar contraseña</span>
                </button>
              )}

              {!isStudent && (
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 font-semibold transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    {isDark ? (
                      <Sun className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Moon className="w-4 h-4 text-indigo-600" />
                    )}
                    <span>{isDark ? "Tema Claro" : "Tema Oscuro"}</span>
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white dark:bg-slate-900 text-slate-700 dark:text-amber-300 border border-slate-200 dark:border-slate-700">
                    {isDark ? "Oscuro" : "Claro"}
                  </span>
                </button>
              )}

              <div className="my-1 border-t border-slate-100" />

              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-rose-700 hover:bg-rose-50 font-bold transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          )}
        </div>
      </div>
      </div>

      {showPasswordModal && !isStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Cambiar Contraseña
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nueva contraseña (mín. 6 caracteres):
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Confirmar contraseña:
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={changingPassword}
                  className="px-4 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl disabled:opacity-50"
                >
                  {changingPassword ? "Guardando..." : "Actualizar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
