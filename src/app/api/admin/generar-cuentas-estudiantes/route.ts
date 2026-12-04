import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const STUDENT_EMAIL_DOMAIN = "estudiantes.pichincha.edu.ec";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Faltan variables de entorno NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY."
    );
  }
  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

async function verifyCallerIsAdminOrDirectora(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  req: NextRequest
): Promise<{ authorized: boolean; status: number; error?: string }> {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) {
    return {
      authorized: false,
      status: 401,
      error: "No autenticado. Se requiere token de sesión.",
    };
  }

  const { data: userData, error: userErr } =
    await supabaseAdmin.auth.getUser(token);
  if (userErr || !userData?.user) {
    return {
      authorized: false,
      status: 401,
      error: "Sesión inválida o expirada.",
    };
  }

  const user = userData.user;
  let rol = String(user.user_metadata?.rol || "").trim().toLowerCase();

  // Verificar rol autoritativo en perfiles_usuarios
  const { data: byId } = await supabaseAdmin
    .from("perfiles_usuarios")
    .select("rol")
    .eq("id", user.id)
    .maybeSingle();

  if (byId?.rol) {
    rol = String(byId.rol).trim().toLowerCase();
  } else if (user.email) {
    const { data: byEmail } = await supabaseAdmin
      .from("perfiles_usuarios")
      .select("rol")
      .ilike("correo", user.email.trim())
      .maybeSingle();
    if (byEmail?.rol) {
      rol = String(byEmail.rol).trim().toLowerCase();
    }
  }

  if (rol !== "admin" && rol !== "directora") {
    return {
      authorized: false,
      status: 403,
      error:
        "Acceso denegado. Solo los perfiles admin o directora pueden generar o restablecer cuentas estudiantiles.",
    };
  }

  return { authorized: true, status: 200 };
}

async function buildAuthEmailMap(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  let page = 1;
  const perPage = 1000;

  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error || !data?.users?.length) break;
    for (const u of data.users) {
      if (u.email) {
        map.set(u.email.trim().toLowerCase(), u.id);
      }
    }
    if (data.users.length < perPage) break;
    page += 1;
  }

  return map;
}

export async function POST(req: NextRequest) {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    const authCheck = await verifyCallerIsAdminOrDirectora(supabaseAdmin, req);

    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.error },
        { status: authCheck.status }
      );
    }

    const body = await req.json().catch(() => ({}));
    const mode = String(body?.mode || "bulk");

    // ------------------------------------------------------------------------
    // MODO INDIVIDUAL: Restablecer contraseña de un estudiante a su cédula
    // ------------------------------------------------------------------------
    if (mode === "reset_password") {
      const estudianteId = String(body?.estudianteId || "").trim();
      if (!estudianteId) {
        return NextResponse.json(
          { error: "Se requiere estudianteId." },
          { status: 400 }
        );
      }

      const { data: st, error: stErr } = await supabaseAdmin
        .from("estudiantes")
        .select("id, cedula, nombres, apellidos, nombres_completos, auth_user_id")
        .eq("id", estudianteId)
        .maybeSingle();

      if (stErr || !st) {
        return NextResponse.json(
          { error: "Estudiante no encontrado." },
          { status: 404 }
        );
      }

      const cleanCedula = String(st.cedula || "").trim();
      if (!cleanCedula || cleanCedula.length < 5) {
        return NextResponse.json(
          { error: "El estudiante no tiene una cédula válida registrada." },
          { status: 400 }
        );
      }

      const email = `${cleanCedula}@${STUDENT_EMAIL_DOMAIN}`.toLowerCase();
      const fullName =
        st.nombres_completos ||
        `${st.apellidos || ""} ${st.nombres || ""}`.trim();
      const metadata = {
        rol: "estudiante",
        estudiante_id: st.id,
        cedula: cleanCedula,
        nombres_completos: fullName,
      };

      let targetAuthId = st.auth_user_id as string | null;

      if (targetAuthId) {
        const { error: updErr } =
          await supabaseAdmin.auth.admin.updateUserById(targetAuthId, {
            email,
            password: cleanCedula,
            email_confirm: true,
            user_metadata: metadata,
          });
        if (updErr) {
          return NextResponse.json({ error: updErr.message }, { status: 500 });
        }
      } else {
        const { data: created, error: createErr } =
          await supabaseAdmin.auth.admin.createUser({
            email,
            password: cleanCedula,
            email_confirm: true,
            user_metadata: metadata,
          });

        if (createErr) {
          const emailMap = await buildAuthEmailMap(supabaseAdmin);
          const existingId = emailMap.get(email);
          if (!existingId) {
            return NextResponse.json(
              { error: createErr.message },
              { status: 500 }
            );
          }
          targetAuthId = existingId;
          await supabaseAdmin.auth.admin.updateUserById(targetAuthId, {
            password: cleanCedula,
            email_confirm: true,
            user_metadata: metadata,
          });
        } else {
          targetAuthId = created.user?.id || null;
        }

        if (targetAuthId) {
          await supabaseAdmin
            .from("estudiantes")
            .update({ auth_user_id: targetAuthId })
            .eq("id", st.id);
        }
      }

      return NextResponse.json({
        ok: true,
        cedula: cleanCedula,
        email,
        auth_user_id: targetAuthId,
      });
    }

    // ------------------------------------------------------------------------
    // MODO MASIVO: Generar cuentas para estudiantes sin auth_user_id
    // ------------------------------------------------------------------------
    const [{ data: pendingStudents, error: pErr }, { count: activeCount }] =
      await Promise.all([
        supabaseAdmin
          .from("estudiantes")
          .select("id, cedula, nombres, apellidos, nombres_completos, auth_user_id")
          .is("auth_user_id", null)
          .eq("activo", true),
        supabaseAdmin
          .from("estudiantes")
          .select("id", { count: "exact", head: true })
          .not("auth_user_id", "is", null)
          .eq("activo", true),
      ]);

    if (pErr) {
      return NextResponse.json({ error: pErr.message }, { status: 500 });
    }

    const list = pendingStudents || [];
    let createdCount = 0;
    let linkedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];
    let cachedEmailMap: Map<string, string> | null = null;

    for (const st of list) {
      const cleanCedula = String(st.cedula || "").trim();
      if (!cleanCedula || cleanCedula.length < 5) {
        skippedCount += 1;
        continue;
      }

      const email = `${cleanCedula}@${STUDENT_EMAIL_DOMAIN}`.toLowerCase();
      const fullName =
        st.nombres_completos ||
        `${st.apellidos || ""} ${st.nombres || ""}`.trim();
      const metadata = {
        rol: "estudiante",
        estudiante_id: st.id,
        cedula: cleanCedula,
        nombres_completos: fullName,
      };

      let authUserId: string | null = null;

      const { data: created, error: createErr } =
        await supabaseAdmin.auth.admin.createUser({
          email,
          password: cleanCedula,
          email_confirm: true,
          user_metadata: metadata,
        });

      if (createErr) {
        const msgLower = createErr.message.toLowerCase();
        const alreadyExists =
          msgLower.includes("already") ||
          msgLower.includes("registered") ||
          msgLower.includes("exists");

        if (alreadyExists) {
          if (!cachedEmailMap) {
            cachedEmailMap = await buildAuthEmailMap(supabaseAdmin);
          }
          const existingId = cachedEmailMap.get(email) || null;
          if (existingId) {
            authUserId = existingId;
            await supabaseAdmin.auth.admin.updateUserById(existingId, {
              user_metadata: metadata,
            });
            linkedCount += 1;
          } else {
            errors.push(`${fullName} (${cleanCedula}): ${createErr.message}`);
            continue;
          }
        } else {
          errors.push(`${fullName} (${cleanCedula}): ${createErr.message}`);
          continue;
        }
      } else if (created?.user?.id) {
        authUserId = created.user.id;
        createdCount += 1;
      }

      if (authUserId) {
        const { error: updErr } = await supabaseAdmin
          .from("estudiantes")
          .update({ auth_user_id: authUserId })
          .eq("id", st.id);
        if (updErr) {
          errors.push(`${fullName}: no se pudo guardar auth_user_id (${updErr.message})`);
        }
      }
    }

    return NextResponse.json({
      ok: true,
      createdCount,
      linkedCount,
      alreadyActiveCount: activeCount || 0,
      skippedCount,
      errors,
    });
  } catch (err: any) {
    console.error("Error en generar-cuentas-estudiantes:", err);
    return NextResponse.json(
      { error: err?.message || "Error interno del servidor." },
      { status: 500 }
    );
  }
}
