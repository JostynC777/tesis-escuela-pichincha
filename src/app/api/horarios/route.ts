import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function getSupabaseServerClient(token?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url) {
    throw new Error("Falta la variable de entorno NEXT_PUBLIC_SUPABASE_URL.");
  }

  if (serviceKey) {
    return createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  if (!anonKey) {
    throw new Error(
      "Faltan variables de entorno SUPABASE_SERVICE_ROLE_KEY o NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }

  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: token
      ? { headers: { Authorization: `Bearer ${token}` } }
      : undefined,
  });
}

function extractAccessToken(req: NextRequest): string {
  const authHeader = req.headers.get("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const directToken = req.cookies.get("sb-access-token")?.value;
  if (directToken) return directToken.trim();
  return "";
}

async function resolveCallerProfile(
  supabaseClient: ReturnType<typeof getSupabaseServerClient>,
  authUserId: string,
  email?: string | null
) {
  const { data: byId } = await supabaseClient
    .from("perfiles_usuarios")
    .select("*")
    .eq("id", authUserId)
    .maybeSingle();
  if (byId) return byId as any;

  const cleanEmail = (email || "").trim();
  if (cleanEmail) {
    const { data: byMail } = await supabaseClient
      .from("perfiles_usuarios")
      .select("*")
      .ilike("correo", cleanEmail)
      .maybeSingle();
    if (byMail) return byMail as any;

    const atIdx = cleanEmail.indexOf("@");
    if (atIdx > 0) {
      const prefix = cleanEmail.slice(0, atIdx);
      const { data: byPrefix } = await supabaseClient
        .from("perfiles_usuarios")
        .select("*")
        .ilike("correo", `${prefix}@%`)
        .limit(1)
        .maybeSingle();
      if (byPrefix) return byPrefix as any;
    }
  }

  return null;
}

async function getTeacherAllowedCourseIds(
  supabaseClient: ReturnType<typeof getSupabaseServerClient>,
  profileIds: string[]
): Promise<string[]> {
  if (profileIds.length === 0) return [];
  const courseSet = new Set<string>();

  for (const pid of profileIds) {
    const [tutorRes, dcRes, dacRes] = await Promise.all([
      supabaseClient.from("cursos").select("id").eq("tutor_id", pid),
      (supabaseClient as any)
        .from("docente_cursos")
        .select("curso_id")
        .eq("docente_id", pid),
      supabaseClient
        .from("docente_asignatura_curso")
        .select("curso_id")
        .eq("docente_id", pid)
        .eq("activo", true),
    ]);

    (tutorRes.data || []).forEach((r: any) => r.id && courseSet.add(String(r.id)));
    if (!dcRes.error && Array.isArray(dcRes.data)) {
      dcRes.data.forEach((r: any) => r.curso_id && courseSet.add(String(r.curso_id)));
    }
    (dacRes.data || []).forEach(
      (r: any) => r.curso_id && courseSet.add(String(r.curso_id))
    );
  }

  return Array.from(courseSet);
}

async function authenticateAndAuthorize(req: NextRequest) {
  const token = extractAccessToken(req);
  if (!token) {
    return {
      errorResponse: NextResponse.json(
        { error: "No autenticado. Inicia sesión nuevamente." },
        { status: 401 }
      ),
    };
  }

  const supabaseClient = getSupabaseServerClient(token);
  const { data: authData, error: authErr } =
    await supabaseClient.auth.getUser(token);

  if (authErr || !authData?.user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Sesión inválida o expirada." },
        { status: 401 }
      ),
    };
  }

  const authUser = authData.user;
  const profile = await resolveCallerProfile(
    supabaseClient,
    authUser.id,
    authUser.email
  );
  const role = String(profile?.rol || authUser.user_metadata?.rol || "")
    .trim()
    .toLowerCase();

  const isDirective =
    role === "directora" || role === "admin" || role === "rectorado";
  const isDocente = role === "docente";

  if (!isDirective && !isDocente) {
    return {
      errorResponse: NextResponse.json(
        { error: "No tienes permisos para modificar horarios." },
        { status: 403 }
      ),
    };
  }

  const candidateIds = Array.from(
    new Set([profile?.id, authUser.id].filter(Boolean))
  ) as string[];
  const allowedCourseIds = isDirective
    ? null
    : await getTeacherAllowedCourseIds(supabaseClient, candidateIds);

  return {
    supabaseClient,
    authUser,
    profile,
    isDirective,
    isDocente,
    allowedCourseIds,
    errorResponse: null,
  };
}

function normalizeFormato(raw: unknown, fileName: string): "pdf" | "excel" | "word" {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "pdf" || val === "excel" || val === "word") return val;
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".doc") || lower.endsWith(".docx")) return "word";
  return "excel";
}

function normalizeTipo(raw: unknown): "estudiantes" | "docente" {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "docente" || val === "docentes") return "docente";
  return "estudiantes";
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateAndAuthorize(req);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => ({}));
    const titulo = String(body?.titulo || "").trim();
    const tipo = normalizeTipo(body?.tipo);
    const cursoId =
      typeof body?.curso_id === "string" && body.curso_id.trim()
        ? body.curso_id.trim()
        : null;
    const archivoUrl = String(body?.archivo_url || "").trim();
    const archivoNombre = String(body?.archivo_nombre || titulo).trim();
    const formato = normalizeFormato(body?.formato, archivoNombre);

    if (!titulo || !archivoUrl) {
      return NextResponse.json(
        { error: "El título y el archivo del horario son obligatorios." },
        { status: 400 }
      );
    }

    if (tipo === "docente" && !auth.isDirective) {
      return NextResponse.json(
        {
          error:
            "Solo Dirección o Administración puede subir el Horario General de Docentes.",
        },
        { status: 403 }
      );
    }

    if (auth.isDocente) {
      if (!cursoId || !auth.allowedCourseIds?.includes(cursoId)) {
        return NextResponse.json(
          {
            error:
              "No tienes permiso para subir horarios en un curso que no tienes asignado.",
          },
          { status: 403 }
        );
      }
    }

    const payload: Record<string, any> = {
      titulo,
      tipo,
      curso_id: tipo === "estudiantes" ? cursoId : null,
      docente_id: null,
      formato,
      archivo_url: archivoUrl,
      archivo_nombre: archivoNombre,
      subido_por: auth.profile?.id || auth.authUser.id,
    };

    const { data, error } = await (auth.supabaseClient as any)
      .from("horarios")
      .insert([payload])
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message || "Error al guardar el horario." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, horario: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error inesperado al guardar horario." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authenticateAndAuthorize(req);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => ({}));
    const id = String(body?.id || "").trim();
    if (!id) {
      return NextResponse.json(
        { error: "Falta el identificador del horario." },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await (
      auth.supabaseClient as any
    )
      .from("horarios")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: "No se encontró el horario solicitado." },
        { status: 404 }
      );
    }

    const existingTipo = normalizeTipo(existing.tipo);
    const nextTipo = body?.tipo ? normalizeTipo(body.tipo) : existingTipo;
    const nextCursoId =
      body?.curso_id !== undefined
        ? typeof body.curso_id === "string" && body.curso_id.trim()
          ? body.curso_id.trim()
          : null
        : existing.curso_id || null;

    if ((existingTipo === "docente" || nextTipo === "docente") && !auth.isDirective) {
      return NextResponse.json(
        {
          error:
            "Solo Dirección o Administración puede editar el Horario General de Docentes.",
        },
        { status: 403 }
      );
    }

    if (auth.isDocente) {
      const existingAllowed =
        existing.curso_id && auth.allowedCourseIds?.includes(String(existing.curso_id));
      const nextAllowed =
        nextCursoId && auth.allowedCourseIds?.includes(String(nextCursoId));

      if (!existingAllowed || !nextAllowed) {
        return NextResponse.json(
          {
            error:
              "No tienes permiso para modificar el horario de un curso que no te pertenece.",
          },
          { status: 403 }
        );
      }
    }

    const titulo = String(body?.titulo || existing.titulo).trim();
    const archivoUrl = String(body?.archivo_url || existing.archivo_url).trim();
    const archivoNombre = String(
      body?.archivo_nombre || existing.archivo_nombre || titulo
    ).trim();
    const formato = normalizeFormato(
      body?.formato || existing.formato,
      archivoNombre
    );

    const updatePayload: Record<string, any> = {
      titulo,
      tipo: nextTipo,
      curso_id: nextTipo === "estudiantes" ? nextCursoId : null,
      docente_id: null,
      formato,
      archivo_url: archivoUrl,
      archivo_nombre: archivoNombre,
    };

    const { data, error } = await (auth.supabaseClient as any)
      .from("horarios")
      .update(updatePayload)
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message || "Error al actualizar el horario." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, horario: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error inesperado al actualizar horario." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authenticateAndAuthorize(req);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => ({}));
    const id = String(body?.id || req.nextUrl.searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json(
        { error: "Falta el identificador del horario." },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await (
      auth.supabaseClient as any
    )
      .from("horarios")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: "No se encontró el horario solicitado." },
        { status: 404 }
      );
    }

    const existingTipo = normalizeTipo(existing.tipo);
    if (existingTipo === "docente" && !auth.isDirective) {
      return NextResponse.json(
        {
          error:
            "Solo Dirección o Administración puede eliminar el Horario General de Docentes.",
        },
        { status: 403 }
      );
    }

    if (auth.isDocente) {
      const existingAllowed =
        existing.curso_id && auth.allowedCourseIds?.includes(String(existing.curso_id));
      if (!existingAllowed) {
        return NextResponse.json(
          {
            error:
              "No tienes permiso para eliminar el horario de un curso que no te pertenece.",
          },
          { status: 403 }
        );
      }
    }

    const { error: delErr } = await (auth.supabaseClient as any)
      .from("horarios")
      .delete()
      .eq("id", id);

    if (delErr) {
      return NextResponse.json(
        { error: delErr.message || "Error al eliminar el horario." },
        { status: 400 }
      );
    }

    const marker = "/storage/v1/object/public/horarios/";
    const fileUrl = String(existing.archivo_url || "");
    if (fileUrl.includes(marker)) {
      const path = fileUrl.split(marker)[1];
      if (path) {
        await auth.supabaseClient.storage
          .from("horarios")
          .remove([decodeURIComponent(path)]);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error inesperado al eliminar horario." },
      { status: 500 }
    );
  }
}
