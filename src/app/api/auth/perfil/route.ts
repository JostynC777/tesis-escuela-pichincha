import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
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

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "Falta SUPABASE_SERVICE_ROLE_KEY en el servidor." },
        { status: 500 }
      );
    }

    const { data: authData, error: authErr } =
      await supabaseAdmin.auth.getUser(token);

    if (authErr || !authData?.user) {
      return NextResponse.json(
        { error: "Sesión inválida o expirada." },
        { status: 401 }
      );
    }

    const user = authData.user;

    const { data: byId } = await supabaseAdmin
      .from("perfiles_usuarios")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (byId) {
      return NextResponse.json({ ok: true, perfil: byId });
    }

    const cleanEmail = (user.email || "").trim();
    if (cleanEmail) {
      const { data: byMail } = await supabaseAdmin
        .from("perfiles_usuarios")
        .select("*")
        .ilike("correo", cleanEmail)
        .maybeSingle();

      if (byMail) {
        return NextResponse.json({ ok: true, perfil: byMail });
      }

      const atIdx = cleanEmail.indexOf("@");
      if (atIdx > 0) {
        const prefix = cleanEmail.slice(0, atIdx);
        const { data: byPrefix } = await supabaseAdmin
          .from("perfiles_usuarios")
          .select("*")
          .ilike("correo", `${prefix}@%`)
          .limit(1)
          .maybeSingle();

        if (byPrefix) {
          return NextResponse.json({ ok: true, perfil: byPrefix });
        }
      }
    }

    return NextResponse.json({ ok: false, perfil: null }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error al consultar perfil." },
      { status: 500 }
    );
  }
}
