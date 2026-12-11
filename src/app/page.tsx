"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { findPerfilUsuario } from "@/lib/roleScope";
import {
  School,
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  QrCode,
  BookOpen,
  Loader2,
  ExternalLink,
  Users,
  ChevronDown,
  Copy,
  Check,
} from "lucide-react";

const SHOW_QUICK_ACCESS = true;

const QUICK_ACCESS_ACCOUNTS: {
  rol: string;
  nombre: string;
  email: string;
  password: string;
}[] = [
  { rol: "Admin", nombre: "Jostyn Cumbajin", email: "admin@pichincha.edu.ec", password: "Pichincha2026*" },
  { rol: "Directora", nombre: "Leticia Maribel Herrera Herrera", email: "leticia.herrera@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (Inicial 1)", nombre: "Maria Laura Simbana Valdez", email: "laura.simbana@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (Inicial 2)", nombre: "Lizeth Alejandra Endara Gomez", email: "lizeth.endara@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (1.º EGB)", nombre: "Silvia Jeanneth Caza Dias", email: "silvia.caza@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (2.º EGB)", nombre: "Myriam Adriana Salcan Herrera", email: "myriam.salcan@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (3.º EGB)", nombre: "Hilda Gabriela Najera Molina", email: "hilda.najera@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (4.º EGB)", nombre: "Milton Andres Valencia Mejia", email: "miltona.valencia@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (5.º EGB)", nombre: "Virna Elizabeth Montalvo Mendoza", email: "virna.montalvo@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (6.º EGB)", nombre: "Ivone Jaqueline Pilco Fernandez", email: "ivone.pilco@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (7.º EGB)", nombre: "Rene Washington Rivadeneira Sanchez", email: "rene.rivadeneira@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (Lengua y Lit.)", nombre: "Roberto Agustin Briceno Mena", email: "agustin.briceno@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (Matemática)", nombre: "Monica Padilla", email: "monicaa.padilla@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (CCNN / Bio / Quím)", nombre: "Mery Elizabeth Chicaiza Defas", email: "merye.chicaiza@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (E. Sociales)", nombre: "Sandra Piedad Gallardo Taipe", email: "sandra.gallardo@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (Inglés)", nombre: "Morayma Aracely Aldas Salinas", email: "morayma.aldas@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (Ed. Física)", nombre: "Danilo Vladimir Escobar Gavilanes", email: "danilo.escobar@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente (Agropecuaria BT)", nombre: "Manuel Esteban Bolanos Paspuel", email: "manuel.bolanos@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente Técnico", nombre: "CARLOS EDUARDO ABRIL ARBOLEDA", email: "carlos@edu.ec", password: "Pichincha2026*" },
  { rol: "Docente EGB", nombre: "Ely Jhanina Freire Gaibor", email: "ely.freire@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente EGB", nombre: "Fredy Adrian Soria Proano", email: "fredy.soria@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente EGB", nombre: "Milton Cerruto Urquizo", email: "milton.cerruto@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente EGB", nombre: "Paulina del Rosario Gordon Piedra", email: "paulina.gordon@docentes.educacion.edu.ec", password: "Pichincha2026*" },
  { rol: "Docente EGB", nombre: "Victor Hugo Castillo", email: "hugo.castillov@docentes.educacion.edu.ec", password: "Pichincha2026*" },
];

export default function LoginPage() {
  const router = useRouter();

  // Estados del Formulario
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [authMismatch, setAuthMismatch] = useState<{
    email: string;
    nombre: string;
    rol: string;
  } | null>(null);
  const [creatingUser, setCreatingUser] = useState(false);
  const [showQuickAccess, setShowQuickAccess] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [schoolImageFailed, setSchoolImageFailed] = useState(false);
  const [inactivityNotice, setInactivityNotice] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reason = new URLSearchParams(window.location.search).get("reason");
    if (reason === "inactivity") {
      setInactivityNotice(true);
    }
  }, []);

  const handleCopyCredentials = async (
    e: React.MouseEvent,
    accEmail: string,
    accPassword: string
  ) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(`${accEmail} | ${accPassword}`);
      setCopiedEmail(accEmail);
      setTimeout(() => setCopiedEmail(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSelectQuickAccount = (accountEmail: string, accountPassword: string) => {
    setEmail(accountEmail);
    setPassword(accountPassword);
    setErrorMessage(null);
    setAuthMismatch(null);
  };

  // Manejador de Autenticación Real con Supabase
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setAuthMismatch(null);

    // Validación de campos vacíos
    if (!email.trim() || !password.trim()) {
      setErrorMessage("Por favor, complete todos los campos (correo o cédula y contraseña).");
      return;
    }

    setLoading(true);

    try {
      const rawIdentifier = email.trim();
      let cleanEmail = rawIdentifier.includes("@")
        ? rawIdentifier.toLowerCase()
        : `${rawIdentifier}@estudiantes.pichincha.edu.ec`.toLowerCase();

      // 1. Intentar autenticación con Supabase Auth
      let { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: password,
      });

      // 1.5 Respaldo de dominios institucionales (@docentes.educacion.edu.ec <-> @uepichincha.edu.ec y prefijo en perfiles_usuarios)
      if (authError && rawIdentifier.includes("@")) {
        const atIdx = cleanEmail.indexOf("@");
        const prefix = cleanEmail.slice(0, atIdx);
        const domain = cleanEmail.slice(atIdx);
        const tried = new Set<string>([cleanEmail]);

        const altDomains: string[] = [];
        if (domain === "@docentes.educacion.edu.ec") {
          altDomains.push("@uepichincha.edu.ec");
        } else if (domain === "@uepichincha.edu.ec") {
          altDomains.push("@docentes.educacion.edu.ec");
        } else {
          altDomains.push("@docentes.educacion.edu.ec", "@uepichincha.edu.ec");
        }

        for (const altDom of altDomains) {
          const altEmail = `${prefix}${altDom}`;
          if (tried.has(altEmail)) continue;
          tried.add(altEmail);
          const retry = await supabase.auth.signInWithPassword({
            email: altEmail,
            password: password,
          });
          if (!retry.error && retry.data?.user) {
            authData = retry.data;
            authError = null;
            cleanEmail = altEmail;
            break;
          }
        }

        // Último respaldo: buscar correo exacto en perfiles_usuarios por prefijo
        if (authError && prefix) {
          const { data: profByPrefix } = await supabase
            .from("perfiles_usuarios")
            .select("correo")
            .ilike("correo", `${prefix}@%`)
            .limit(1)
            .maybeSingle();

          const dbEmail = String((profByPrefix as any)?.correo || "")
            .trim()
            .toLowerCase();
          if (dbEmail && !tried.has(dbEmail)) {
            const retryDb = await supabase.auth.signInWithPassword({
              email: dbEmail,
              password: password,
            });
            if (!retryDb.error && retryDb.data?.user) {
              authData = retryDb.data;
              authError = null;
              cleanEmail = dbEmail;
            }
          }
        }
      }

      // 2. Detectar mismatch: usuario existe en perfiles_usuarios pero NO en Supabase Auth
      if (authError) {
        const isUserNotFound =
          authError.message?.toLowerCase().includes("user not found") ||
          authError.message?.toLowerCase().includes("invalid login credentials") ||
          authError.code === "auth/user-not-found" ||
          authError.status === 400;

        if (isUserNotFound) {
          const existingProfile = await findPerfilUsuario(null, cleanEmail);
          if (existingProfile) {
            setAuthMismatch({
              email: cleanEmail,
              nombre: existingProfile.nombres_completos || "",
              rol: existingProfile.rol || "",
            });
            return;
          }
          setErrorMessage(
            "Credenciales no reconocidas en el sistema de la Escuela Pichincha. Verifique su correo institucional."
          );
          return;
        }

        setErrorMessage(authError.message || "No se pudo iniciar sesión en Supabase.");
        return;
      }

      // 2.5 Verificar si es cuenta de Estudiante/Familia
      const { data: studentRow } = authData?.user?.id
        ? await supabase
            .from("estudiantes")
            .select("id, cedula, nombres, apellidos, nombres_completos")
            .eq("auth_user_id", authData.user.id)
            .maybeSingle()
        : { data: null };

      if (
        authData?.user?.user_metadata?.rol === "estudiante" ||
        studentRow
      ) {
        const st: any = studentRow;
        const studentName =
          st?.nombres_completos ||
          `${st?.apellidos || ""} ${st?.nombres || ""}`.trim() ||
          authData?.user?.user_metadata?.nombres_completos ||
          "Estudiante";

        if (typeof window !== "undefined") {
          sessionStorage.setItem("escuela_user_role", "estudiante");
          sessionStorage.setItem("escuela_user_name", studentName);
          sessionStorage.setItem("escuela_user_email", cleanEmail);
          localStorage.setItem("escuela_user_role", "estudiante");
          localStorage.setItem("escuela_user_name", studentName);
          localStorage.setItem("escuela_user_email", cleanEmail);
        }
        router.push("/dashboard/student");
        return;
      }

      // 3. Buscar perfil en perfiles_usuarios: primero por id = user.id, fallback por correo (ilike)
      const profile = await findPerfilUsuario(
        authData?.user?.id,
        authData?.user?.email || cleanEmail
      );

      if (!profile) {
        setErrorMessage(
          "Credenciales no reconocidas en el sistema de la Escuela Pichincha. Verifique su correo institucional."
        );
        return;
      }

      // 4. Autenticación exitosa - Guardar información en sesión
      const resolvedEmail = (profile.correo || authData?.user?.email || cleanEmail).trim().toLowerCase();
      if (typeof window !== "undefined") {
        sessionStorage.setItem("escuela_user_role", profile.rol || "");
        sessionStorage.setItem("escuela_user_name", profile.nombres_completos || "");
        sessionStorage.setItem("escuela_user_email", resolvedEmail);
        localStorage.setItem("escuela_user_role", profile.rol || "");
        localStorage.setItem("escuela_user_name", profile.nombres_completos || "");
        localStorage.setItem("escuela_user_email", resolvedEmail);
      }

      const userRole = (profile.rol || "").trim().toUpperCase();

      // 5. Enrutamiento según el rol oficial devuelto por Supabase
      if (userRole === "ADMIN" || userRole === "RECTORADO" || userRole === "DIRECTORA") {
        router.push("/dashboard/admin");
      } else if (userRole === "DOCENTE") {
        router.push("/dashboard/teacher");
      } else {
        router.push("/dashboard/student");
      }
    } catch (err: any) {
      setErrorMessage(
        "Error de conexión al verificar credenciales con la base de datos de Supabase. Verifique su conexión a internet."
      );
    } finally {
      setLoading(false);
    }
  };

  // Función para crear usuario en Supabase Auth (solo admin)
  const handleCreateAuthUser = async () => {
    if (!authMismatch) return;

    setCreatingUser(true);
    setErrorMessage(null);

    try {
      // Usar supabase.auth.admin.createUser requiere service_role key
      // En el cliente, usamos signUp para permitir al usuario crear su propia cuenta
      const { error } = await supabase.auth.signUp({
        email: authMismatch.email,
        password: "Pichincha2026*", // Contraseña inicial temporal
        options: {
          data: {
            nombres_completos: authMismatch.nombre,
            rol: authMismatch.rol,
          },
        },
      });

      if (error) {
        if (error.message.includes("already registered") || error.message.includes("User already registered")) {
          setErrorMessage(
            "Este correo ya tiene una cuenta en Supabase Auth. Intente iniciar sesión con su contraseña."
          );
        } else {
          setErrorMessage(
            `Error al crear credenciales: ${error.message}. Contacte al administrador del sistema.`
          );
        }
        return;
      }

      // Éxito: credenciales creadas, ahora intentar login automáticamente
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email: authMismatch.email,
        password: "Pichincha2026*",
      });

      if (loginError) {
        setErrorMessage(
          "Credenciales creadas exitosamente. Por favor, inicie sesión manualmente con la contraseña temporal: Pichincha2026*"
        );
        setAuthMismatch(null);
        return;
      }

      // Login automático exitoso
      if (typeof window !== "undefined") {
        sessionStorage.setItem("escuela_user_role", authMismatch.rol || "");
        sessionStorage.setItem("escuela_user_name", authMismatch.nombre || "");
        sessionStorage.setItem("escuela_user_email", authMismatch.email);
        localStorage.setItem("escuela_user_role", authMismatch.rol || "");
        localStorage.setItem("escuela_user_name", authMismatch.nombre || "");
        localStorage.setItem("escuela_user_email", authMismatch.email);
      }

      const userRole = (authMismatch.rol || "").toUpperCase();

      if (userRole === "ADMIN" || userRole === "RECTORADO") {
        router.push("/dashboard/admin");
      } else if (userRole === "DOCENTE") {
        router.push("/dashboard/teacher");
      } else {
        router.push("/dashboard/student");
      }
    } catch (err: any) {
      setErrorMessage(
        "Error de conexión al crear credenciales en Supabase Auth. Verifique su conexión a internet."
      );
    } finally {
      setCreatingUser(false);
    }
  };

  // Función para cerrar el aviso de mismatch
  const dismissAuthMismatch = () => {
    setAuthMismatch(null);
    setErrorMessage(null);
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-slate-50">

      {/* =====================================================================
          MITAD IZQUIERDA: BRANDING INSTITUCIONAL (ESCUELA PICHINCHA - LLOA)
      ===================================================================== */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 xl:p-16 bg-gradient-to-br from-blue-950 via-blue-900 to-indigo-950 text-white overflow-hidden">

        {/* Patrón de luz y fondo geométrico sutil */}
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          <div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-400 rounded-full blur-3xl" />
          <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-indigo-400 rounded-full blur-3xl" />
        </div>

        {/* Encabezado Superior: MINEDEC */}
        <div className="relative z-10">
          <div className="inline-flex items-center gap-3 px-4 py-2 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 mb-6">
            <div className="w-8 h-8 rounded-xl bg-blue-700 flex items-center justify-center font-black text-white text-xs shadow-inner">
              EC
            </div>
            <div className="flex flex-col text-left">
              <span className="text-[11px] font-extrabold tracking-wider uppercase text-blue-200">
                MINEDEC — Ministerio de Educación, Deporte y Cultura
              </span>
              <span className="text-[10px] text-slate-300 font-medium">
                Gobierno de la República del Ecuador • Zona 9 • Distrito 17D06
              </span>
            </div>
          </div>

          <div className="space-y-3 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-800/80 text-blue-200 text-xs font-bold border border-blue-700/60">
              <School className="w-3.5 h-3.5" />
              <span>AMIE: 17H01836 • Parroquia Rural Lloa</span>
            </div>

            <h1 className="text-3xl xl:text-4xl 2xl:text-5xl font-black tracking-tight leading-tight text-white">
              Unidad Educativa &quot;Pichincha&quot;
            </h1>

            <p className="text-base xl:text-lg font-bold text-blue-200 leading-snug">
              Sistema de Gestión Académica
            </p>
          </div>
        </div>

        {/* Bloque Central Visual y Ligero */}
        <div className="relative z-10 max-w-lg my-6">
          <div className="rounded-2xl border border-white/15 bg-white/5 backdrop-blur-md p-4 space-y-4 shadow-xl">
            <div className="relative rounded-xl overflow-hidden bg-gradient-to-b from-blue-900/60 to-slate-900/80 border border-white/10">
              {!schoolImageFailed ? (
                <div className="relative h-52 w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/escuela-pichincha.jpg"
                    alt='Unidad Educativa "Pichincha"'
                    onError={() => setSchoolImageFailed(true)}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/20 to-transparent" />
                </div>
              ) : (
                <svg
                  viewBox="0 0 560 220"
                  className="w-full h-52 block"
                  role="img"
                  aria-label="Ilustración institucional Escuela Pichincha y montañas de Lloa"
                >
                  <defs>
                    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1e3a8a" stopOpacity="0.85" />
                      <stop offset="100%" stopColor="#0f172a" stopOpacity="0.95" />
                    </linearGradient>
                    <linearGradient id="mountBack" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.4" />
                      <stop offset="100%" stopColor="#1e293b" stopOpacity="0.85" />
                    </linearGradient>
                    <linearGradient id="mountFront" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563eb" stopOpacity="0.55" />
                      <stop offset="100%" stopColor="#0f172a" stopOpacity="0.95" />
                    </linearGradient>
                  </defs>
                  <rect width="560" height="220" fill="url(#skyGrad)" />
                  <circle cx="465" cy="48" r="24" fill="#93c5fd" fillOpacity="0.2" />
                  <circle cx="465" cy="48" r="14" fill="#dbeafe" fillOpacity="0.35" />
                  {/* Montañas de Lloa / Pichincha */}
                  <path
                    d="M0 165 L95 92 L185 140 L285 68 L395 135 L480 86 L560 148 L560 220 L0 220 Z"
                    fill="url(#mountBack)"
                  />
                  <path
                    d="M0 182 L130 120 L235 162 L355 104 L465 155 L560 125 L560 220 L0 220 Z"
                    fill="url(#mountFront)"
                  />
                  {/* Fachada escolar moderna */}
                  <rect x="145" y="122" width="270" height="72" rx="6" fill="#f8fafc" fillOpacity="0.95" />
                  <polygon points="135,124 280,82 425,124" fill="#1d4ed8" />
                  <rect x="248" y="96" width="64" height="26" rx="4" fill="#1e40af" />
                  <circle cx="280" cy="109" r="7" fill="#93c5fd" />
                  {/* Puerta central */}
                  <rect x="262" y="150" width="36" height="44" rx="4" fill="#1e3a8a" />
                  <rect x="267" y="156" width="12" height="38" rx="2" fill="#3b82f6" fillOpacity="0.45" />
                  <rect x="281" y="156" width="12" height="38" rx="2" fill="#3b82f6" fillOpacity="0.45" />
                  {/* Ventanas laterales */}
                  <rect x="165" y="142" width="26" height="24" rx="3" fill="#93c5fd" fillOpacity="0.7" />
                  <rect x="203" y="142" width="26" height="24" rx="3" fill="#93c5fd" fillOpacity="0.7" />
                  <rect x="331" y="142" width="26" height="24" rx="3" fill="#93c5fd" fillOpacity="0.7" />
                  <rect x="369" y="142" width="26" height="24" rx="3" fill="#93c5fd" fillOpacity="0.7" />
                  {/* Elementos digitales sutiles */}
                  <rect x="28" y="28" width="96" height="28" rx="8" fill="#ffffff" fillOpacity="0.09" stroke="#93c5fd" strokeOpacity="0.3" />
                  <circle cx="43" cy="42" r="4" fill="#34d399" />
                  <rect x="54" y="38" width="54" height="3.5" rx="2" fill="#e2e8f0" fillOpacity="0.7" />
                  <rect x="54" y="45" width="36" height="3" rx="1.5" fill="#93c5fd" fillOpacity="0.55" />
                  <rect x="424" y="148" width="108" height="28" rx="8" fill="#ffffff" fillOpacity="0.09" stroke="#93c5fd" strokeOpacity="0.3" />
                  <rect x="436" y="157" width="14" height="10" rx="2" fill="#60a5fa" fillOpacity="0.8" />
                  <rect x="456" y="158" width="60" height="3.5" rx="2" fill="#e2e8f0" fillOpacity="0.7" />
                  <rect x="456" y="165" width="42" height="3" rx="1.5" fill="#93c5fd" fillOpacity="0.55" />
                  {/* Base */}
                  <rect x="0" y="194" width="560" height="26" fill="#0f172a" fillOpacity="0.65" />
                </svg>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/10 border border-white/10 text-xs font-bold text-blue-100">
                <QrCode className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                <span className="truncate">Asistencia QR</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/10 border border-white/10 text-xs font-bold text-blue-100">
                <BookOpen className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="truncate">Libreta Digital</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/10 border border-white/10 text-xs font-bold text-blue-100">
                <Users className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                <span className="truncate">Portal Familias</span>
              </div>
            </div>
          </div>
        </div>

        {/* Pie de Página Izquierdo */}
        <div className="relative z-10 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
          <span>Año Lectivo 2026 – 2027 • Quito, Ecuador</span>
          <div className="flex items-center gap-1.5 text-blue-300 font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Acceso Seguro</span>
          </div>
        </div>

      </div>

      {/* =====================================================================
          MITAD DERECHA: FORMULARIO INTERACTIVO DE LOGIN
      ===================================================================== */}
      <div className="flex flex-col justify-between p-6 sm:p-12 lg:p-16 xl:p-20 overflow-y-auto">

        {/* Barra Superior Derecha */}
        <div className="flex items-center justify-between w-full pb-4">
          <div className="flex items-center gap-2 lg:hidden">
            <div className="h-9 w-9 rounded-xl bg-blue-700 text-white flex items-center justify-center shadow-sm">
              <School className="w-5 h-5" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-black text-slate-900 leading-tight">
                Escuela Pichincha
              </span>
              <span className="text-[10px] text-slate-500 font-bold">
                Lloa • AMIE 17H01836
              </span>
            </div>
          </div>

          <Link
            href="/portal"
            className="ml-auto inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-blue-700 transition-colors py-1.5 px-3 rounded-xl hover:bg-slate-100"
          >
            <span>Ver Portal Informativo</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Contenedor Central del Formulario */}
        <div className="w-full max-w-md mx-auto my-auto py-8">

          <div className="text-center mb-8">
            <div className="flex flex-col items-center text-center mb-5">
              <img
                src="/logos/escudo-pichincha.png"
                alt='Escudo Unidad Educativa "Pichincha"'
                className="w-20 h-20 object-contain mx-auto mb-3 drop-shadow-sm"
              />
              <p className="text-sm font-extrabold text-slate-900 tracking-tight">
                Unidad Educativa &quot;Pichincha&quot;
              </p>
              <p className="text-[11px] font-semibold text-slate-500">
                AMIE: 17H01836 • Lloa, Quito
              </p>
            </div>

            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Iniciar Sesión
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1.5">
              Ingrese sus credenciales institucionales para acceder a su panel de gestión académica.
            </p>
          </div>

          {/* Aviso de cierre automático por inactividad */}
          {inactivityNotice && (
            <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-2.5 text-xs font-semibold shadow-sm">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Tu sesión se cerró automáticamente por 10 minutos de inactividad para proteger la información institucional. Inicia sesión nuevamente.
              </span>
            </div>
          )}

          {/* Formulario Principal */}
          <form onSubmit={handleSubmit} className="space-y-5">

            {/* Campo 1: Correo Institucional o Cédula de estudiante */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Correo institucional o Cédula de estudiante
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="ej. laura.simbana@pichincha.edu.ec o 1712345678"
                  required
                  className="w-full pl-10 pr-4 py-2.5 text-xs font-bold bg-white border border-slate-300 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all text-slate-900 placeholder:text-slate-400 placeholder:font-normal shadow-sm"
                />
              </div>
            </div>

            {/* Campo 2: Contraseña con Toggle Ojito */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Contraseña
                </label>
                <span className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer">
                  ¿Olvidó su clave?
                </span>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="••••••••••••"
                  required
                  className="w-full pl-10 pr-11 py-2.5 text-xs font-bold bg-white border border-slate-300 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all text-slate-900 placeholder:text-slate-400 placeholder:font-normal shadow-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors focus:outline-none"
                  title={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Botón Principal: Ingresar al Sistema */}
            <button
              type="submit"
              disabled={loading}
              className={`w-full py-3 px-4 rounded-2xl font-black text-xs text-white transition-all shadow-md flex items-center justify-center gap-2 ${
                loading
                  ? "bg-blue-400 cursor-not-allowed"
                  : "bg-blue-700 hover:bg-blue-800 active:scale-[0.99] shadow-blue-700/20"
              }`}
            >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Validando credenciales...</span>
                  </>
                ) : (
                <>
                  <span>Ingresar al Sistema</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {/* Mensaje de Error Elegante en Rojo */}
            {errorMessage && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5 animate-in fade-in duration-300">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <span className="font-bold block">Error de autenticación</span>
                  <span className="text-[11px] text-rose-700">{errorMessage}</span>
                </div>
              </div>
            )}

            {/* Aviso de Mismatch: Usuario existe en perfiles_usuarios pero no en Supabase Auth */}
            {authMismatch && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 animate-in fade-in duration-300">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-amber-100 shrink-0">
                    <AlertCircle className="w-5 h-5 text-amber-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-sm">Credenciales de Auth no encontradas</span>
                      <button
                        onClick={dismissAuthMismatch}
                        className="text-amber-600 hover:text-amber-800 font-bold text-lg leading-none p-1"
                        title="Cerrar"
                      >
                        ×
                      </button>
                    </div>
                    <p className="text-[11px] text-amber-700 mb-3">
                      El usuario <span className="font-bold">{authMismatch.nombre}</span>
                      ({authMismatch.email}) está registrado en la base de datos de la Escuela Pichincha
                      con rol <span className="font-bold">{authMismatch.rol}</span>,
                      pero <span className="font-bold">no tiene credenciales creadas en Supabase Auth</span>.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleCreateAuthUser}
                        disabled={creatingUser}
                        className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {creatingUser ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Creando credenciales...</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Crear credenciales en Supabase Auth</span>
                          </>
                        )}
                      </button>
                      <span className="text-[10px] text-amber-600 font-semibold">
                        Contraseña inicial: <span className="font-mono bg-amber-100 px-1 rounded">Pichincha2026*</span>
                      </span>
                    </div>
                    <p className="text-[10px] text-amber-500 mt-2">
                      Nota: El usuario deberá cambiar su contraseña en el primer inicio de sesión.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </form>

          {/* Panel temporal desplegable: Acceso Rápido (Modo Pruebas) */}
          {SHOW_QUICK_ACCESS && (
            <div className="mt-5 pt-4 border-t border-slate-200/80">
              <button
                type="button"
                onClick={() => setShowQuickAccess((prev) => !prev)}
                className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-blue-600" />
                  <span>Cuentas Registradas — Acceso Rápido</span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                    showQuickAccess ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showQuickAccess && (
                <div className="mt-2.5 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm space-y-1.5">
                  <div className="flex items-center justify-between px-2 py-1 text-[11px] text-slate-500">
                    <span>Clic para autocompletar o copiar credenciales</span>
                    <span className="font-mono font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                      Pichincha2026*
                    </span>
                  </div>

                  <div className="max-h-60 overflow-y-auto space-y-1 pr-0.5">
                    {QUICK_ACCESS_ACCOUNTS.map((acc) => {
                      const isSelected = email.trim().toLowerCase() === acc.email.toLowerCase();
                      const isCopied = copiedEmail === acc.email;
                      return (
                        <div
                          key={acc.email}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleSelectQuickAccount(acc.email, acc.password)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleSelectQuickAccount(acc.email, acc.password);
                            }
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                            isSelected
                              ? "border-blue-600 bg-blue-50/70"
                              : "border-slate-100 hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-800 truncate">
                              {acc.rol} — {acc.nombre}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isSelected && (
                                <span className="text-[10px] font-bold text-blue-700">
                                  Listo
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) =>
                                  handleCopyCredentials(e, acc.email, acc.password)
                                }
                                title="Copiar correo y contraseña"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 text-[10px] font-bold"
                              >
                                {isCopied ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{isCopied ? "Copiado" : "Copiar"}</span>
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5 text-[10px] text-slate-500 font-mono">
                            <span className="truncate">{acc.email}</span>
                            <span className="shrink-0 text-slate-400">{acc.password}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pie de Página Derecho */}
        <div className="pt-6 border-t border-slate-100 text-center text-xs text-slate-400">
          <p>
            Sistema de Gestión Académica • Unidad Educativa &quot;Pichincha&quot;
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            AMIE: 17H01836 • Zona 9 • Distrito 17D06 • Lloa, Cantón Quito
          </p>
        </div>

      </div>

    </div>
  );
}