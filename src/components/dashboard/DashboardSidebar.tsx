"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { findPerfilUsuario } from "@/lib/roleScope";
import { useActiveSeasonalTheme } from "@/components/SeasonalThemeOverlay";
import { SantaHatBadge } from "@/components/SantaHatBadge";

function getInitials(name: string | undefined | null): string {
  if (!name) return "DOC";
  const clean = name.replace(/^(msc\.|lic\.|ing\.|lcda\.|dr\.|dra\.|prof\.)\s+/i, "").trim();
  const parts = clean.split(" ").filter(Boolean);
  if (parts.length === 0) return "DOC";
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
import {
  School,
  LayoutDashboard,
  ClipboardList,
  QrCode,
  BarChart3,
  ExternalLink,
  LogOut,
  UserCheck,
  AlertTriangle,
  GraduationCap,
  Settings,
  BookOpen,
  TrendingUp,
  Users,
  CalendarClock,
  FolderOpen,
  MessageSquare,
  FileText,
  ShieldAlert,
  X,
} from "lucide-react";

interface DashboardSidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function DashboardSidebar({ mobileOpen, onCloseMobile }: DashboardSidebarProps) {
  const pathname = usePathname();
  const isChristmas = useActiveSeasonalTheme() === "navidad";
  const [activeUser, setActiveUser] = useState<{
    name: string;
    role: string;
    email: string;
    cargo: string;
    avatarUrl?: string | null;
  }>({
    name: "Docente Titular",
    role: "DOCENTE",
    email: "",
    cargo: "Docente Pichincha",
    avatarUrl: null,
  });

  useEffect(() => {
    async function loadActiveUser() {
      let authUserId = "";
      let email = "";
      try {
        const { data } = await supabase.auth.getUser();
        if (data?.user?.id) authUserId = data.user.id;
        if (data?.user?.email) email = data.user.email;
      } catch (err) {}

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
            email: email,
          }));
        }
      }

      if (authUserId || email) {
        try {
          const profile = await findPerfilUsuario(authUserId, email);

          if (profile) {
            setActiveUser({
              name: profile.nombres_completos || "Docente Titular",
              role: profile.rol || "DOCENTE",
              email: profile.correo || "",
              cargo: profile.cargo || "Docente Pichincha",
              avatarUrl: (profile as any).avatar_url || null,
            });
          }
        } catch (e) {}
      }
    }

    loadActiveUser();
    if (typeof window !== "undefined") {
      window.addEventListener("perfil-avatar-updated", loadActiveUser);
      return () => window.removeEventListener("perfil-avatar-updated", loadActiveUser);
    }
  }, [pathname]);

  const normRole = activeUser.role.trim().toLowerCase();
  const isDocente = normRole === "docente";
  const isDece = normRole === "dece";
  const isDirective =
    normRole === "directora" || normRole === "admin" || normRole === "rectorado";

  const directiveNavigation = [
    {
      name: "Analítica Directiva",
      href: "/dashboard/admin/analytics",
      icon: TrendingUp,
      badge: "Rectorado",
    },
    {
      name: "Repositorio Drive",
      href: "/dashboard/admin/drive",
      icon: FolderOpen,
      badge: "Directora",
    },
    {
      name: "Gestión de Estudiantes",
      href: "/dashboard/admin/students",
      icon: Users,
      badge: "Nómina & QR",
    },
    {
      name: "Horarios de Clases",
      href: "/dashboard/horarios",
      icon: CalendarClock,
      badge: "PDF / Excel",
    },
    {
      name: "Casos de Vulnerabilidad",
      href: "/dashboard/dece/vulnerabilidad",
      icon: ShieldAlert,
      badge: "Confidencial",
    },
    {
      name: "Alertas DECE & Riesgo",
      href: "/dashboard/analytics",
      icon: BarChart3,
      badge: "Prevención",
    },
    {
      name: "Portal de Familias",
      href: "/dashboard/student",
      icon: GraduationCap,
      badge: "Estudiante",
    },
    {
      name: "Gestión Institucional",
      href: "/dashboard/admin/settings",
      icon: Settings,
      badge: "Directora",
    },
    {
      name: "Mi Perfil",
      href: "/dashboard/teacher/profile",
      icon: UserCheck,
      badge: "Cuenta",
    },
  ];

  const deceNavigation = [
    {
      name: "Nómina de Estudiantes",
      href: "/dashboard/dece/students",
      icon: Users,
      badge: "Todos",
    },
    {
      name: "Casos de Vulnerabilidad",
      href: "/dashboard/dece/vulnerabilidad",
      icon: ShieldAlert,
      badge: "Confidencial",
    },
    {
      name: "Archivos y Fichas DECE",
      href: "/dashboard/dece/files",
      icon: FileText,
      badge: "Fichas",
    },
    {
      name: "Mensajería DECE",
      href: "/dashboard/dece/messages",
      icon: MessageSquare,
      badge: "Mensajes",
    },
    {
      name: "Mi Perfil",
      href: "/dashboard/dece/profile",
      icon: UserCheck,
      badge: "DECE",
    },
  ];

  const navigation = [
    {
      name: "Resumen General",
      href: "/dashboard",
      icon: LayoutDashboard,
      badge: "Inicio",
    },
    {
      name: "Registro de Notas (70/10/20)",
      href: "/dashboard/teacher/grades",
      icon: ClipboardList,
      badge: "Trimestral",
    },
    {
      name: "Alerta de Desempeño (< 7)",
      href: "/dashboard/teacher/alerta-desempeno",
      icon: AlertTriangle,
      badge: "Acta RAT",
    },
    {
      name: "Sábana General de Notas",
      href: "/dashboard/teacher",
      icon: UserCheck,
      badge: "Anual",
    },
    {
      name: "Asistencia Híbrida QR",
      href: "/dashboard/teacher/attendance",
      icon: QrCode,
      badge: "QR & Manual",
    },
    {
      name: "Planificaciones Curriculares",
      href: "/dashboard/teacher/planificaciones",
      icon: BookOpen,
      badge: "PDF Semanal",
      teacherOnly: true,
    },
    {
      name: "Horarios de Clases",
      href: "/dashboard/horarios",
      icon: CalendarClock,
      badge: "PDF / Excel",
    },
    {
      name: isDocente ? "Mi Perfil Docente" : "Mi Perfil",
      href: "/dashboard/teacher/profile",
      icon: UserCheck,
      badge: isDocente ? "Docente" : "Cuenta",
    },
    {
      name: "Analítica Directiva",
      href: "/dashboard/admin",
      icon: TrendingUp,
      badge: "Rectorado",
      adminOnly: true,
    },
    {
      name: "Repositorio Drive",
      href: "/dashboard/admin/drive",
      icon: FolderOpen,
      badge: "Directora",
      adminOnly: true,
    },
    {
      name: "Gestión de Estudiantes",
      href: "/dashboard/admin/students",
      icon: Users,
      badge: "Nómina & QR",
    },
    {
      name: "Casos de Vulnerabilidad",
      href: "/dashboard/dece/vulnerabilidad",
      icon: ShieldAlert,
      badge: "Confidencial",
      adminOnly: true,
    },
    {
      name: "Alertas DECE & Riesgo",
      href: "/dashboard/analytics",
      icon: BarChart3,
      badge: "Prevención",
      adminOnly: true,
    },
    {
      name: "Portal de Familias",
      href: "/dashboard/student",
      icon: GraduationCap,
      badge: "Estudiante",
    },
    {
      name: "Gestión Institucional",
      href: "/dashboard/admin/settings",
      icon: Settings,
      badge: "Directora",
      adminOnly: true,
    },
  ];

  const visibleNavigation = isDece
    ? deceNavigation
    : isDirective
    ? directiveNavigation
    : navigation.filter(
        (item) =>
          !(isDocente && (item as any).adminOnly) &&
          !(!isDocente && (item as any).teacherOnly)
      );

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm md:hidden"
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between transition-transform duration-300 ease-in-out md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {!isChristmas && (
          <div className="h-[3px] w-full crest-accent-bar shrink-0 print:hidden" />
        )}
        <div className="flex-1 overflow-y-auto">
          <div className="h-20 flex items-center justify-between px-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
            <Link
              href={
                isDece
                  ? "/dashboard/dece/students"
                  : isDirective
                  ? "/dashboard/admin/analytics"
                  : "/dashboard"
              }
              onClick={onCloseMobile}
              className="flex items-center gap-3 group"
            >
              <div className="relative shrink-0">
                <img
                  src="/logos/escudo-pichincha.png"
                  alt='Escudo Unidad Educativa "Pichincha"'
                  className="h-10 w-10 object-contain shrink-0"
                />
                {isChristmas && <SantaHatBadge />}
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100 tracking-tight leading-tight">
                  Unidad Educativa &quot;Pichincha&quot;
                </span>
                <span className="text-[10px] text-blue-700 dark:text-blue-400 font-bold uppercase tracking-wider">
                  Lloa • MINEDEC
                </span>
              </div>
            </Link>
            <button
              type="button"
              onClick={onCloseMobile}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200 md:hidden"
              aria-label="Cerrar menú"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <div className="px-4 py-6 space-y-1">
            <div className="px-3 pb-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Áreas Administrativas
            </div>

            {visibleNavigation.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href === "/dashboard/admin/analytics" &&
                  pathname === "/dashboard/admin");
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onCloseMobile}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                    isActive
                      ? "bg-blue-700 text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-slate-500 dark:text-slate-400"}`} />
                    <span>{item.name}</span>
                  </div>

                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-200"
                    }`}
                  >
                    {item.badge}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Bottom Section */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3 bg-slate-50/50 dark:bg-slate-900">
          <Link
            href="/portal"
            className="flex items-center justify-between px-3 py-2 rounded-xl text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors font-medium"
          >
            <span className="flex items-center gap-2">
              <ExternalLink className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Ver Portal Público</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">Web</span>
          </Link>

          <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-2.5 overflow-visible min-w-0">
              <div className="relative shrink-0">
                {activeUser.avatarUrl ? (
                  <img
                    src={activeUser.avatarUrl}
                    alt={activeUser.name}
                    className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold flex items-center justify-center text-xs shrink-0">
                    {getInitials(activeUser.name)}
                  </div>
                )}
                {isChristmas && (
                  <SantaHatBadge className="absolute -top-2 -right-1.5 w-5 h-4 rotate-12 pointer-events-none select-none print:hidden" />
                )}
              </div>
              <div className="overflow-hidden">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block truncate">
                  {activeUser.name}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-300 block truncate">
                  {activeUser.cargo || activeUser.email || "Docente Titular"}
                </span>
              </div>
            </div>

            <Link
              href="/"
              onClick={() => {
                if (typeof window !== "undefined") {
                  sessionStorage.clear();
                  localStorage.removeItem("escuela_user_email");
                  localStorage.removeItem("escuela_user_name");
                  localStorage.removeItem("escuela_user_role");
                }
              }}
              title="Cerrar sesión"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </aside>
    </>
  );
}
