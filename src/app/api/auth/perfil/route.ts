import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SAFE_PROFILE_COLUMNS =
  "id, cedula, nombres_completos, correo, rol, telefono, titulo_academico, cargo, carpeta_drive_url, avatar_url, activo";

function getSupabaseServerClient(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url) return null;

  if (serviceKey) {
    return createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  if (!anonKey) return null;

  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (!token) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const supabaseClient = getSupabaseServerClient(token);
    if (!supabaseClient) {
      return NextResponse.json(
        { error: "Faltan variables de entorno de Supabase en el servidor." },
        { status: 500 }
      );
    }

    const { data: authData, error: authErr } =
      await supabaseClient.auth.getUser(token);

    if (authErr || !authData?.user) {
      return NextResponse.json(
        { error: "Sesión inválida o expirada." },
        { status: 401 }
      );
    }

    const user = authData.user;

    const { data: byId, error: byIdErr } = await supabaseClient
      .from("perfiles_usuarios")
      .select(SAFE_PROFILE_COLUMNS)
      .eq("id", user.id)
      .maybeSingle();

    if (byIdErr) {
      console.error("Error /api/auth/perfil por id:", byIdErr);
    }
    if (byId) {
      return NextResponse.json({ ok: true, perfil: byId });
    }

    const cleanEmail = (user.email || "").trim();
    if (cleanEmail) {
      const { data: byMail, error: byMailErr } = await supabaseClient
        .from("perfiles_usuarios")
        .select(SAFE_PROFILE_COLUMNS)
        .ilike("correo", cleanEmail)
        .maybeSingle();

      if (byMailErr) {
        console.error("Error /api/auth/perfil por correo:", byMailErr);
      }
      if (byMail) {
        return NextResponse.json({ ok: true, perfil: byMail });
      }

      const atIdx = cleanEmail.indexOf("@");
      if (atIdx > 0) {
        const prefix = cleanEmail.slice(0, atIdx);
        const { data: byPrefix, error: byPrefixErr } = await supabaseClient
          .from("perfiles_usuarios")
          .select(SAFE_PROFILE_COLUMNS)
          .ilike("correo", `${prefix}@%`)
          .limit(1)
          .maybeSingle();

        if (byPrefixErr) {
          console.error("Error /api/auth/perfil por prefijo:", byPrefixErr);
        }
        if (byPrefix) {
          return NextResponse.json({ ok: true, perfil: byPrefix });
        }
      }
    }

    return NextResponse.json(
      { ok: false, perfil: null, error: "Perfil no encontrado en perfiles_usuarios." },
      { status: 404 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error al consultar perfil." },
      { status: 500 }
    );
  }
}
