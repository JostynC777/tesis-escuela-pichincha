import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Faltan variables de entorno NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY."
    );
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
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

async function resolveProfileByAuth(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  authUserId: string,
  email?: string | null
) {
  const { data: byId } = await supabaseAdmin
    .from("perfiles_usuarios")
    .select("*")
    .eq("id", authUserId)
    .maybeSingle();
  if (byId) return byId as any;

  const cleanEmail = (email || "").trim();
  if (cleanEmail) {
    const { data: byMail } = await supabaseAdmin
      .from("perfiles_usuarios")
      .select("*")
      .ilike("correo", cleanEmail)
      .maybeSingle();
    if (byMail) return byMail as any;
  }
  return null;
}

async function findAuthUserForProfile(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  profileId: string,
  currentCorreo?: string | null
) {
  const { data: directData } = await supabaseAdmin.auth.admin.getUserById(
    profileId
  );
  if (directData?.user) return directData.user;

  const cleanCorreo = (currentCorreo || "").trim().toLowerCase();
  if (!cleanCorreo) return null;

  const { data: listData } = await supabaseAdmin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  const users = listData?.users || [];
  const exact = users.find(
    (u) => (u.email || "").trim().toLowerCase() === cleanCorreo
  );
  if (exact) return exact;

  const prefix = cleanCorreo.split("@")[0];
  if (prefix) {
    return (
      users.find(
        (u) => (u.email || "").trim().toLowerCase().split("@")[0] === prefix
      ) || null
    );
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const token = extractAccessToken(req);
    if (!token) {
      return NextResponse.json(
        { error: "No autenticado. Inicia sesión nuevamente." },
        { status: 401 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: authData, error: authErr } =
      await supabaseAdmin.auth.getUser(token);

    if (authErr || !authData?.user) {
      return NextResponse.json(
        { error: "Sesión inválida o expirada." },
        { status: 401 }
      );
    }

    const callerProfile = await resolveProfileByAuth(
      supabaseAdmin,
      authData.user.id,
      authData.user.email
    );
    const callerRole = String(
      callerProfile?.rol || authData.user.user_metadata?.rol || ""
    )
      .trim()
      .toLowerCase();

    if (
      callerRole !== "admin" &&
      callerRole !== "directora" &&
      callerRole !== "rectorado"
    ) {
      return NextResponse.json(
        {
          error:
            "Acceso denegado. Solo Administración o Dirección puede modificar credenciales.",
        },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const id = typeof body?.id === "string" && body.id.trim() ? body.id.trim() : null;
    const cedula = String(body?.cedula || "").trim() || null;
    const nombres_completos = String(body?.nombres_completos || "").trim();
    const correo = String(body?.correo || "").trim().toLowerCase();
    const telefono = String(body?.telefono || "").trim() || null;
    const cargo = String(body?.cargo || "Docente Titular").trim();
    const titulo_academico = String(body?.titulo_academico || "").trim() || null;
    const rol = String(body?.rol || "docente").trim().toLowerCase();
    const password =
      typeof body?.password === "string" ? body.password.trim() : "";

    if (!nombres_completos || !correo) {
      return NextResponse.json(
        { error: "Nombres completos y correo son obligatorios." },
        { status: 400 }
      );
    }

    if (password && password.length < 6) {
      return NextResponse.json(
        { error: "La contraseña debe tener al menos 6 caracteres." },
        { status: 400 }
      );
    }

    if (id) {
      const { data: existingProfile, error: profErr } = await supabaseAdmin
        .from("perfiles_usuarios")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (profErr || !existingProfile) {
        return NextResponse.json(
          { error: "No se encontró el perfil del usuario." },
          { status: 404 }
        );
      }

      const authUser = await findAuthUserForProfile(
        supabaseAdmin,
        id,
        existingProfile.correo
      );

      if (authUser) {
        const authUpdates: Record<string, any> = {
          user_metadata: {
            ...(authUser.user_metadata || {}),
            nombres_completos,
            rol,
          },
        };

        const currentAuthEmail = (authUser.email || "").trim().toLowerCase();
        if (correo !== currentAuthEmail) {
          authUpdates.email = correo;
          authUpdates.email_confirm = true;
        }

        if (password) {
          authUpdates.password = password;
        }

        const { error: updAuthErr } =
          await supabaseAdmin.auth.admin.updateUserById(authUser.id, authUpdates);

        if (updAuthErr) {
          return NextResponse.json(
            {
              error: `Error al actualizar cuenta de acceso en Auth: ${updAuthErr.message}`,
            },
            { status: 400 }
          );
        }
      } else if (password) {
        const { error: createMissingAuthErr } =
          await supabaseAdmin.auth.admin.createUser({
            email: correo,
            password,
            email_confirm: true,
            user_metadata: { nombres_completos, rol },
          });
        if (createMissingAuthErr) {
          return NextResponse.json(
            {
              error: `Error al crear cuenta en Auth: ${createMissingAuthErr.message}`,
            },
            { status: 400 }
          );
        }
      }

      const profileUpdates: Record<string, any> = {
        cedula,
        nombres_completos,
        correo,
        telefono,
        cargo,
        titulo_academico,
        rol,
        updated_at: new Date().toISOString(),
      };

      if (password) {
        profileUpdates.password_visible = password;
      }

      let { data: updatedProfile, error: updProfErr } = await (
        supabaseAdmin.from("perfiles_usuarios") as any
      )
        .update(profileUpdates)
        .eq("id", id)
        .select("*")
        .single();

      if (updProfErr && /password_visible/i.test(updProfErr.message || "")) {
        delete profileUpdates.password_visible;
        const retry = await (supabaseAdmin.from("perfiles_usuarios") as any)
          .update(profileUpdates)
          .eq("id", id)
          .select("*")
          .single();
        updatedProfile = retry.data;
        updProfErr = retry.error;
      }

      if (updProfErr) {
        return NextResponse.json(
          { error: updProfErr.message || "Error al actualizar el perfil." },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        perfil: updatedProfile,
        authUpdated: Boolean(authUser || password),
      });
    }

    if (!password || password.length < 6) {
      return NextResponse.json(
        {
          error:
            "Ingresa una contraseña inicial de al menos 6 caracteres para el nuevo usuario.",
        },
        { status: 400 }
      );
    }

    const { data: createdAuth, error: createAuthErr } =
      await supabaseAdmin.auth.admin.createUser({
        email: correo,
        password,
        email_confirm: true,
        user_metadata: { nombres_completos, rol },
      });

    if (createAuthErr || !createdAuth?.user) {
      return NextResponse.json(
        {
          error:
            createAuthErr?.message ||
            "No se pudo crear la cuenta de acceso en Supabase Auth.",
        },
        { status: 400 }
      );
    }

    const insertPayload: Record<string, any> = {
      id: createdAuth.user.id,
      cedula,
      nombres_completos,
      correo,
      telefono,
      cargo,
      titulo_academico,
      rol,
      activo: true,
      password_visible: password,
    };

    let { data: insertedProfile, error: insErr } = await (
      supabaseAdmin.from("perfiles_usuarios") as any
    )
      .insert([insertPayload])
      .select("*")
      .single();

    if (insErr && /password_visible/i.test(insErr.message || "")) {
      delete insertPayload.password_visible;
      const retry = await (supabaseAdmin.from("perfiles_usuarios") as any)
        .insert([insertPayload])
        .select("*")
        .single();
      insertedProfile = retry.data;
      insErr = retry.error;
    }

    if (insErr) {
      return NextResponse.json(
        { error: insErr.message || "Error al guardar el perfil en la tabla." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      perfil: insertedProfile,
      authUpdated: true,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error inesperado al actualizar docente." },
      { status: 500 }
    );
  }
}
