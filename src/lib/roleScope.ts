import { supabase } from "@/lib/supabase";
import { PerfilUsuario } from "@/types/database.types";

export interface UserScope {
  profileId: string;
  authUserId: string;
  email: string;
  nombresCompletos: string;
  rol: string;
  cedula: string;
  isAdmin: boolean;
  allowedCourseIds: string[] | null;
}

export function normalizeCursoKey(nombre: string | null | undefined): string {
  const norm = String(nombre || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[°º.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!norm) return "";

  const isBach =
    norm.includes("bachillerato") ||
    norm.includes("bgu") ||
    norm.includes("bt");
  if (isBach) {
    if (/^(1|1ro|1ero|primer|primero)\b/.test(norm)) return "1_bachillerato";
    if (/^(2|2do|segundo)\b/.test(norm)) return "2_bachillerato";
    if (/^(3|3ro|3ero|tercer|tercero)\b/.test(norm)) return "3_bachillerato";
  }

  return norm;
}

/**
 * Busca el perfil en `perfiles_usuarios` primero por `id = userId`
 * y, si no existe coincidencia, hace fallback por `correo` case-insensitive (`ilike`).
 */
const SAFE_PROFILE_COLUMNS =
  "id, cedula, nombres_completos, correo, rol, telefono, titulo_academico, cargo, carpeta_drive_url, avatar_url, activo";

export async function findPerfilUsuario(
  userId?: string | null,
  email?: string | null
): Promise<PerfilUsuario | null> {
  if (userId) {
    const { data: byId, error: byIdErr } = await supabase
      .from("perfiles_usuarios")
      .select(SAFE_PROFILE_COLUMNS)
      .eq("id", userId)
      .maybeSingle();
    if (byIdErr) {
      console.error("Error consultando perfiles_usuarios por id:", byIdErr);
    }
    if (byId) return byId as unknown as PerfilUsuario;
  }

  const cleanEmail = (email || "").trim();
  if (cleanEmail) {
    const { data: byEmail, error: byEmailErr } = await supabase
      .from("perfiles_usuarios")
      .select(SAFE_PROFILE_COLUMNS)
      .ilike("correo", cleanEmail)
      .maybeSingle();
    if (byEmailErr) {
      console.error("Error consultando perfiles_usuarios por correo:", byEmailErr);
    }
    if (byEmail) return byEmail as unknown as PerfilUsuario;

    const atIdx = cleanEmail.indexOf("@");
    if (atIdx > 0) {
      const prefix = cleanEmail.slice(0, atIdx);
      const { data: byPrefix, error: byPrefixErr } = await supabase
        .from("perfiles_usuarios")
        .select(SAFE_PROFILE_COLUMNS)
        .ilike("correo", `${prefix}@%`)
        .limit(1)
        .maybeSingle();
      if (byPrefixErr) {
        console.error("Error consultando perfiles_usuarios por prefijo:", byPrefixErr);
      }
      if (byPrefix) return byPrefix as unknown as PerfilUsuario;
    }
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (token) {
      const res = await fetch("/api/auth/perfil", {
        method: "POST",
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        if (json?.perfil) return json.perfil as PerfilUsuario;
      }
    }
  } catch (err) {
    console.error("Error en respaldo /api/auth/perfil:", err);
  }

  return null;
}

export async function getUserCourseScope(): Promise<UserScope> {
  let authUserId = "";
  let email = "";
  let authMetaRole = "";
  let authMetaCedula = "";
  let authMetaName = "";
  try {
    const { data: authData } = await supabase.auth.getUser();
    if (authData?.user?.id) authUserId = authData.user.id;
    if (authData?.user?.email) email = authData.user.email;
    authMetaRole = String(authData?.user?.user_metadata?.rol || "").trim().toLowerCase();
    authMetaCedula = String(authData?.user?.user_metadata?.cedula || "").trim();
    authMetaName = String(authData?.user?.user_metadata?.nombres_completos || "").trim();
  } catch {
    // ignore
  }

  if (authMetaRole === "estudiante" || authMetaRole === "familia") {
    return {
      profileId: authUserId,
      authUserId,
      email,
      nombresCompletos: authMetaName,
      rol: "estudiante",
      cedula: authMetaCedula,
      isAdmin: false,
      allowedCourseIds: [],
    };
  }

  if (authUserId) {
    const { data: stByAuth } = await supabase
      .from("estudiantes")
      .select("id, cedula, nombres, apellidos, nombres_completos")
      .eq("auth_user_id", authUserId)
      .maybeSingle();

    if (stByAuth) {
      const st: any = stByAuth;
      return {
        profileId: authUserId,
        authUserId,
        email,
        nombresCompletos:
          st.nombres_completos || `${st.apellidos || ""} ${st.nombres || ""}`.trim(),
        rol: "estudiante",
        cedula: st.cedula || authMetaCedula,
        isAdmin: false,
        allowedCourseIds: [],
      };
    }
  }

  if (!email && typeof window !== "undefined") {
    email =
      sessionStorage.getItem("escuela_user_email") ||
      localStorage.getItem("escuela_user_email") ||
      "";
  }

  let profileId = "";
  let rol = "docente"; // Fail-closed por defecto
  let cedula = "";
  let nombresCompletos = "";

  const prof = await findPerfilUsuario(authUserId, email);
  if (prof) {
    profileId = prof.id;
    rol = String(prof.rol || "docente").trim().toLowerCase();
    cedula = prof.cedula || "";
    nombresCompletos = prof.nombres_completos || "";
    if (!email && prof.correo) email = prof.correo;
  } else if (typeof window !== "undefined") {
    const storedRole =
      sessionStorage.getItem("escuela_user_role") ||
      localStorage.getItem("escuela_user_role");
    if (storedRole) rol = storedRole.trim().toLowerCase();
  }

  const isAdmin =
    rol === "admin" || rol === "rectorado" || rol === "directora";

  if (isAdmin) {
    return {
      profileId,
      authUserId,
      email,
      nombresCompletos,
      rol,
      cedula,
      isAdmin: true,
      allowedCourseIds: null,
    };
  }

  if (rol === "dece") {
    return {
      profileId,
      authUserId,
      email,
      nombresCompletos,
      rol,
      cedula,
      isAdmin: false,
      allowedCourseIds: null,
    };
  }

  if (rol === "estudiante" || rol === "familia") {
    return {
      profileId,
      authUserId,
      email,
      nombresCompletos,
      rol,
      cedula,
      isAdmin: false,
      allowedCourseIds: [],
    };
  }

  // Rol docente: fail-closed -> solo cursos asignados en docente_cursos, tutor_id o docente_asignatura_curso
  if (!profileId && !authUserId) {
    return {
      profileId: "",
      authUserId: "",
      email,
      nombresCompletos,
      rol: "docente",
      cedula,
      isAdmin: false,
      allowedCourseIds: [],
    };
  }

  const candidateTeacherIds = Array.from(
    new Set([profileId, authUserId].filter(Boolean))
  );
  const courseSet = new Set<string>();

  const [tutorRes, dcRes, dacRes, allCoursesRes] = await Promise.all([
    supabase.from("cursos").select("id").in("tutor_id", candidateTeacherIds),
    (supabase as any)
      .from("docente_cursos")
      .select("curso_id")
      .in("docente_id", candidateTeacherIds),
    supabase
      .from("docente_asignatura_curso")
      .select("curso_id, activo")
      .in("docente_id", candidateTeacherIds),
    supabase.from("cursos").select("id, nombre"),
  ]);

  (tutorRes.data || []).forEach((r: any) => r.id && courseSet.add(r.id));
  if (!dcRes.error && dcRes.data) {
    dcRes.data.forEach((r: any) => r.curso_id && courseSet.add(r.curso_id));
  }
  (dacRes.data || [])
    .filter((r: any) => r.activo !== false)
    .forEach((r: any) => r.curso_id && courseSet.add(r.curso_id));

  const allCourses = (allCoursesRes.data || []) as Array<{ id: string; nombre: string }>;
  const matchedKeys = new Set<string>();
  allCourses.forEach((c) => {
    if (courseSet.has(c.id)) {
      const k = normalizeCursoKey(c.nombre);
      if (k) matchedKeys.add(k);
    }
  });
  if (matchedKeys.size > 0) {
    allCourses.forEach((c) => {
      const k = normalizeCursoKey(c.nombre);
      if (k && matchedKeys.has(k)) {
        courseSet.add(c.id);
      }
    });
  }

  return {
    profileId,
    authUserId,
    email,
    nombresCompletos,
    rol,
    cedula,
    isAdmin: false,
    allowedCourseIds: Array.from(courseSet),
  };
}
