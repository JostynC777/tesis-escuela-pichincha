import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  canonicalCourseName,
  parseDocxHorarios,
  parseExcelHorarios,
  type ParsedHorarioBlock,
} from "@/lib/horariosParser";

function normalizeCursoKey(raw: string): string {
  return canonicalCourseName(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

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

  const { data: byAuth } = await supabaseClient
    .from("perfiles_usuarios")
    .select("*")
    .eq("auth_user_id", authUserId)
    .maybeSingle();
  if (byAuth) return byAuth as any;

  const cleanEmail = (email || "").trim();
  if (cleanEmail) {
    const { data: byMail } = await supabaseClient
      .from("perfiles_usuarios")
      .select("*")
      .ilike("correo", cleanEmail)
      .maybeSingle();
    if (byMail) return byMail as any;
  }

  return null;
}

function normText(v: string): string {
  return String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenMatchScore(a: string, b: string): number {
  const na = normText(a);
  const nb = normText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 100;
  if (na.includes(nb) || nb.includes(na)) return 80;
  const ta = na.split(" ").filter((t) => t.length >= 3);
  const tb = nb.split(" ").filter((t) => t.length >= 3);
  if (ta.length === 0 || tb.length === 0) return 0;
  let hits = 0;
  for (const t of ta) {
    if (tb.some((x) => x === t || x.includes(t) || t.includes(x))) {
      hits++;
    }
  }
  return Math.round((hits / Math.max(ta.length, tb.length)) * 60);
}

export async function POST(req: NextRequest) {
  try {
    const token = extractAccessToken(req);
    if (!token) {
      return NextResponse.json(
        { error: "Sesión no autenticada." },
        { status: 401 }
      );
    }

    const supabaseServer = getSupabaseServerClient(token);
    const { data: authData, error: authErr } = await supabaseServer.auth.getUser(token);
    if (authErr || !authData?.user) {
      return NextResponse.json(
        { error: "Sesión inválida o expirada." },
        { status: 401 }
      );
    }

    const profile = await resolveCallerProfile(
      supabaseServer,
      authData.user.id,
      authData.user.email
    );
    const role = String(profile?.rol || "").trim().toLowerCase();
    if (!["admin", "directora", "rectorado"].includes(role)) {
      return NextResponse.json(
        { error: "Solo Directora o Admin pueden importar bloques de horarios." },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const rawFiles = [
      ...formData.getAll("files"),
      ...formData.getAll("file"),
    ].filter((f): f is File => f instanceof File && f.size > 0);

    if (rawFiles.length === 0) {
      return NextResponse.json(
        { error: "Debes seleccionar al menos un archivo Excel (.xlsx/.xls) o Word (.docx)." },
        { status: 400 }
      );
    }

    const allBlocks: ParsedHorarioBlock[] = [];
    for (const file of rawFiles) {
      const lowerName = file.name.toLowerCase();
      if (
        !lowerName.endsWith(".xlsx") &&
        !lowerName.endsWith(".xls") &&
        !lowerName.endsWith(".docx")
      ) {
        return NextResponse.json(
          { error: `Formato no compatible en ${file.name}. Usa .xlsx, .xls o .docx.` },
          { status: 400 }
        );
      }
      const arrBuf = await file.arrayBuffer();
      const buf = Buffer.from(arrBuf);
      const parsed = lowerName.endsWith(".docx")
        ? await parseDocxHorarios(buf, file.name)
        : parseExcelHorarios(buf, file.name);
      allBlocks.push(...parsed);
    }

    if (allBlocks.length === 0) {
      return NextResponse.json(
        {
          error:
            "No se detectaron bloques horarios con días (Lunes a Viernes) y horas válidas en los archivos enviados.",
        },
        { status: 400 }
      );
    }

    const [{ data: cursosData }, { data: perfilesData }, { data: dacData }] =
      await Promise.all([
        supabaseServer.from("cursos").select("*"),
        supabaseServer
          .from("perfiles_usuarios")
          .select("id, auth_user_id, nombres_completos, correo, rol"),
        supabaseServer
          .from("docente_asignatura_curso")
          .select(
            "docente_id, curso_id, activo, asignatura:asignaturas(id, nombre), curso:cursos(id, nombre)"
          ),
      ]);

    const cursosList = (cursosData || []) as any[];
    const perfilesList = (perfilesData || []) as any[];
    const dacList = ((dacData || []) as any[]).filter((d) => d.activo !== false);

    const cursoByKey = new Map<string, any>();
    for (const c of cursosList) {
      const k = normalizeCursoKey(c.nombre);
      if (k) cursoByKey.set(k, c);
    }

    const findBestProfileByName = (rawName: string): any | null => {
      if (!rawName) return null;
      let best: any = null;
      let bestScore = 0;
      for (const p of perfilesList) {
        const s = tokenMatchScore(rawName, p.nombres_completos || "");
        if (s > bestScore) {
          bestScore = s;
          best = p;
        }
      }
      return bestScore >= 35 ? best : null;
    };

    const resolveDocenteForBlock = (
      block: ParsedHorarioBlock,
      cursoRow: any | null
    ): { docenteId: string | null; docenteNombre: string | null } => {
      const blockCourseKey = normalizeCursoKey(block.curso_nombre);

      let bestDac: any = null;
      let bestDacScore = 0;
      for (const d of dacList) {
        const dacCourseKey = normalizeCursoKey(d.curso?.nombre || "");
        const sameCourse =
          (cursoRow && d.curso_id === cursoRow.id) ||
          (blockCourseKey && dacCourseKey === blockCourseKey);
        if (!sameCourse) continue;
        const subjName = d.asignatura?.nombre || "";
        const score = tokenMatchScore(block.asignatura, subjName);
        if (score > bestDacScore) {
          bestDacScore = score;
          bestDac = d;
        }
      }

      if (bestDac && bestDacScore >= 40) {
        const prof = perfilesList.find(
          (p) => p.id === bestDac.docente_id || p.auth_user_id === bestDac.docente_id
        );
        return {
          docenteId: prof?.auth_user_id || prof?.id || bestDac.docente_id || null,
          docenteNombre: prof?.nombres_completos || block.tutor_nombre || null,
        };
      }

      const byTutor = findBestProfileByName(block.tutor_nombre);
      if (byTutor) {
        return {
          docenteId: byTutor.auth_user_id || byTutor.id,
          docenteNombre: byTutor.nombres_completos,
        };
      }

      const tutorColId = cursoRow?.docente_tutor_id || cursoRow?.tutor_id || null;
      if (tutorColId) {
        const prof = perfilesList.find(
          (p) => p.id === tutorColId || p.auth_user_id === tutorColId
        );
        return {
          docenteId: prof?.auth_user_id || prof?.id || tutorColId,
          docenteNombre: prof?.nombres_completos || block.tutor_nombre || null,
        };
      }

      return {
        docenteId: null,
        docenteNombre: block.tutor_nombre || null,
      };
    };

    const dedupMap = new Map<string, any>();
    for (const b of allBlocks) {
      const cKey = normalizeCursoKey(b.curso_nombre);
      const cursoRow = cursoByKey.get(cKey) || null;
      const resolvedCursoNombre = cursoRow?.nombre || b.curso_nombre;
      const { docenteId, docenteNombre } = resolveDocenteForBlock(b, cursoRow);
      const uniqKey = `${resolvedCursoNombre}__${b.dia_semana}__${b.hora_inicio}`;
      dedupMap.set(uniqKey, {
        curso_id: cursoRow?.id || null,
        curso_nombre: resolvedCursoNombre,
        docente_id: docenteId,
        docente_nombre: docenteNombre,
        asignatura: b.asignatura,
        dia_semana: b.dia_semana,
        hora_inicio: b.hora_inicio,
        hora_fin: b.hora_fin,
        activo: true,
      });
    }

    const rowsToInsert = Array.from(dedupMap.values());
    const affectedCourses = Array.from(
      new Set(rowsToInsert.map((r) => r.curso_nombre))
    );

    if (affectedCourses.length > 0) {
      await supabaseServer
        .from("horarios_clases")
        .delete()
        .in("curso_nombre", affectedCourses);
    }

    const chunkSize = 100;
    for (let i = 0; i < rowsToInsert.length; i += chunkSize) {
      const chunk = rowsToInsert.slice(i, i + chunkSize);
      const { error: insErr } = await supabaseServer
        .from("horarios_clases")
        .insert(chunk);
      if (insErr) {
        return NextResponse.json(
          { error: insErr.message },
          { status: 500 }
        );
      }
    }

    const matchedTeachersCount = rowsToInsert.filter((r) => Boolean(r.docente_id)).length;

    return NextResponse.json({
      ok: true,
      totalParsed: allBlocks.length,
      totalInserted: rowsToInsert.length,
      matchedTeachersCount,
      courses: affectedCourses,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error al importar bloques de horarios." },
      { status: 500 }
    );
  }
}
