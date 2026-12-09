import { supabase } from "@/lib/supabase";
import { PerfilUsuario } from "@/types/database.types";

export interface UserScope {
  profileId: string;
  email: string;
  nombresCompletos: string;
  rol: string;
  cedula: string;
  isAdmin: boolean;
  allowedCourseIds: string[] | null;
}

/**
 * Busca el perfil en `perfiles_usuarios` primero por `id = userId`
 * y, si no existe coincidencia, hace fallback por `correo` case-insensitive (`ilike`).
 */
export async function findPerfilUsuario(
  userId?: string | null,
  email?: string | null
): Promise<PerfilUsuario | null> {
  if (userId) {
    const { data: byId } = await supabase
      .from("perfiles_usuarios")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (byId) return byId as unknown as PerfilUsuario;
  }

  const cleanEmail = (email || "").trim();
  if (cleanEmail) {
    const { data: byEmail } = await supabase
      .from("perfiles_usuarios")
      .select("*")
      .ilike("correo", cleanEmail)
      .maybeSingle();
    if (byEmail) return byEmail as unknown as PerfilUsuario;

    const atIdx = cleanEmail.indexOf("@");
    if (atIdx > 0) {
      const prefix = cleanEmail.slice(0, atIdx);
      const { data: byPrefix } = await supabase
        .from("perfiles_usuarios")
        .select("*")
        .ilike("correo", `${prefix}@%`)
        .limit(1)
        .maybeSingle();
      if (byPrefix) return byPrefix as unknown as PerfilUsuario;
    }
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
      email,
      nombresCompletos,
      rol,
      cedula,
      isAdmin: true,
      allowedCourseIds: null,
    };
  }

  if (rol === "estudiante" || rol === "familia") {
    return {
      profileId,
      email,
      nombresCompletos,
      rol,
      cedula,
      isAdmin: false,
      allowedCourseIds: [],
    };
  }

  // Rol docente: fail-closed -> solo cursos asignados en docente_cursos, tutor_id o docente_asignatura_curso
  if (!profileId) {
    return {
      profileId: "",
      email,
      nombresCompletos,
      rol: "docente",
      cedula,
      isAdmin: false,
      allowedCourseIds: [],
    };
  }

  const courseSet = new Set<string>();

  const [tutorRes, dcRes, dacRes] = await Promise.all([
    supabase.from("cursos").select("id").eq("tutor_id", profileId),
    (supabase as any)
      .from("docente_cursos")
      .select("curso_id")
      .eq("docente_id", profileId),
    supabase
      .from("docente_asignatura_curso")
      .select("curso_id")
      .eq("docente_id", profileId)
      .eq("activo", true),
  ]);

  (tutorRes.data || []).forEach((r: any) => r.id && courseSet.add(r.id));
  if (!dcRes.error && dcRes.data) {
    dcRes.data.forEach((r: any) => r.curso_id && courseSet.add(r.curso_id));
  }
  (dacRes.data || []).forEach((r: any) => r.curso_id && courseSet.add(r.curso_id));

  return {
    profileId,
    email,
    nombresCompletos,
    rol,
    cedula,
    isAdmin: false,
    allowedCourseIds: Array.from(courseSet),
  };
}
