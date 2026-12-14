import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
        { error: "No tienes permisos para gestionar estudiantes." },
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

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateAndAuthorize(req);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => ({}));
    const cedula = String(body?.cedula || "").replace(/\D/g, "").slice(0, 10);
    const nombres = String(body?.nombres || "").trim();
    const apellidos = String(body?.apellidos || "").trim();
    const cursoId = String(body?.curso_id || "").trim();
    const tutorId =
      typeof body?.tutor_id === "string" && body.tutor_id.trim()
        ? body.tutor_id.trim()
        : null;
    const nombreRepresentante =
      typeof body?.nombre_representante === "string" &&
      body.nombre_representante.trim()
        ? body.nombre_representante.trim()
        : null;
    const telefonoRepresentante =
      typeof body?.telefono_representante === "string" &&
      body.telefono_representante.trim()
        ? body.telefono_representante.trim()
        : null;
    const alertaDece = String(body?.alerta_dece || "estable").trim();
    const observacionDece =
      typeof body?.observacion_dece === "string" && body.observacion_dece.trim()
        ? body.observacion_dece.trim()
        : null;

    if (!cedula || cedula.length < 9 || !nombres || !apellidos || !cursoId) {
      return NextResponse.json(
        { error: "Cédula válida, nombres, apellidos y curso son obligatorios." },
        { status: 400 }
      );
    }

    if (auth.isDocente && !auth.allowedCourseIds?.includes(cursoId)) {
      return NextResponse.json(
        {
          error:
            "No tienes permiso para matricular estudiantes en un curso que no tienes asignado.",
        },
        { status: 403 }
      );
    }

    const payload = {
      cedula,
      nombres,
      apellidos,
      curso_id: cursoId,
      tutor_id: tutorId,
      codigo_qr: `PICH-${cedula}`,
      nombre_representante: nombreRepresentante,
      telefono_representante: telefonoRepresentante,
      alerta_dece: alertaDece,
      observacion_dece: observacionDece,
      activo: true,
    };

    const { data, error } = await (auth.supabaseClient as any)
      .from("estudiantes")
      .insert([payload])
      .select("*, curso:cursos(id, nombre, tutor_id), tutor:perfiles_usuarios(id, nombres_completos)")
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message || "Error al crear el estudiante." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, estudiante: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error inesperado al crear estudiante." },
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
        { error: "Falta el identificador del estudiante." },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await (
      auth.supabaseClient as any
    )
      .from("estudiantes")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json(
        { error: fetchErr.message || "Error al consultar el estudiante." },
        { status: 400 }
      );
    }
    if (!existing) {
      return NextResponse.json(
        { error: "No se encontró el estudiante solicitado." },
        { status: 404 }
      );
    }

    const cedula = String(body?.cedula ?? existing.cedula)
      .replace(/\D/g, "")
      .slice(0, 10);
    const nombres = String(body?.nombres ?? existing.nombres).trim();
    const apellidos = String(body?.apellidos ?? existing.apellidos).trim();
    const cursoId = String(body?.curso_id ?? existing.curso_id).trim();
    const tutorId =
      body?.tutor_id !== undefined
        ? typeof body.tutor_id === "string" && body.tutor_id.trim()
          ? body.tutor_id.trim()
          : null
        : existing.tutor_id;
    const nombreRepresentante =
      body?.nombre_representante !== undefined
        ? typeof body.nombre_representante === "string" &&
          body.nombre_representante.trim()
          ? body.nombre_representante.trim()
          : null
        : existing.nombre_representante;
    const telefonoRepresentante =
      body?.telefono_representante !== undefined
        ? typeof body.telefono_representante === "string" &&
          body.telefono_representante.trim()
          ? body.telefono_representante.trim()
          : null
        : existing.telefono_representante;
    const alertaDece = String(body?.alerta_dece ?? existing.alerta_dece ?? "estable").trim();
    const observacionDece =
      body?.observacion_dece !== undefined
        ? typeof body.observacion_dece === "string" &&
          body.observacion_dece.trim()
          ? body.observacion_dece.trim()
          : null
        : existing.observacion_dece;

    if (!cedula || cedula.length < 9 || !nombres || !apellidos || !cursoId) {
      return NextResponse.json(
        { error: "Cédula válida, nombres, apellidos y curso son obligatorios." },
        { status: 400 }
      );
    }

    if (auth.isDocente) {
      const currentAllowed = auth.allowedCourseIds?.includes(String(existing.curso_id));
      const nextAllowed = auth.allowedCourseIds?.includes(cursoId);
      if (!currentAllowed || !nextAllowed) {
        return NextResponse.json(
          {
            error:
              "No tienes permiso para editar estudiantes fuera de tus cursos asignados.",
          },
          { status: 403 }
        );
      }
    }

    const updatePayload = {
      cedula,
      nombres,
      apellidos,
      curso_id: cursoId,
      tutor_id: tutorId,
      codigo_qr: `PICH-${cedula}`,
      nombre_representante: nombreRepresentante,
      telefono_representante: telefonoRepresentante,
      alerta_dece: alertaDece,
      observacion_dece: observacionDece,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await (auth.supabaseClient as any)
      .from("estudiantes")
      .update(updatePayload)
      .eq("id", id)
      .select("*, curso:cursos(id, nombre, tutor_id), tutor:perfiles_usuarios(id, nombres_completos)");

    if (error) {
      return NextResponse.json(
        { error: error.message || "Error al actualizar el estudiante." },
        { status: 400 }
      );
    }

    const updatedRow = Array.isArray(data) ? data[0] : data;
    if (!updatedRow) {
      return NextResponse.json(
        {
          error:
            "No se aplicó la actualización en la base de datos (verifica las políticas RLS o permisos de servicio).",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true, estudiante: updatedRow });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error inesperado al actualizar estudiante." },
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
        { error: "Falta el identificador del estudiante." },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await (
      auth.supabaseClient as any
    )
      .from("estudiantes")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json(
        { error: fetchErr.message || "Error al consultar el estudiante." },
        { status: 400 }
      );
    }
    if (!existing) {
      return NextResponse.json(
        { error: "No se encontró el estudiante solicitado." },
        { status: 404 }
      );
    }

    if (auth.isDocente) {
      const allowed = auth.allowedCourseIds?.includes(String(existing.curso_id));
      if (!allowed) {
        return NextResponse.json(
          {
            error:
              "No tienes permiso para eliminar estudiantes de un curso que no te pertenece.",
          },
          { status: 403 }
        );
      }
    }

    const childTables = [
      "asistencias",
      "calificaciones",
      "alertas_dece",
      "alertas_desempeno",
      "informes_dece",
      "notificaciones",
    ];

    for (const table of childTables) {
      const { error: childErr } = await (auth.supabaseClient as any)
        .from(table)
        .delete()
        .eq("estudiante_id", id);

      if (childErr) {
        const msg = String(childErr.message || "");
        const isMissingTableOrCol =
          childErr.code === "42P01" ||
          childErr.code === "42703" ||
          childErr.code === "PGRST205" ||
          /Could not find the table|relation .* does not exist|column .* does not exist/i.test(
            msg
          );
        if (!isMissingTableOrCol) {
          return NextResponse.json(
            {
              error: `No se pudieron limpiar los registros relacionados en ${table}: ${msg}`,
            },
            { status: 400 }
          );
        }
      }
    }

    const { data: deletedRows, error: delErr } = await (
      auth.supabaseClient as any
    )
      .from("estudiantes")
      .delete()
      .eq("id", id)
      .select("id");

    if (delErr) {
      return NextResponse.json(
        { error: delErr.message || "Error al eliminar el estudiante." },
        { status: 400 }
      );
    }

    if (!Array.isArray(deletedRows) || deletedRows.length === 0) {
      return NextResponse.json(
        {
          error:
            "No se eliminó el estudiante en la base de datos (verifica las políticas RLS o restricciones).",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true, id });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error inesperado al eliminar estudiante." },
      { status: 500 }
    );
  }
}
