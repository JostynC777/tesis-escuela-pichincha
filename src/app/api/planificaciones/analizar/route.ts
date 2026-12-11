import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import mammoth from "mammoth";

export const runtime = "nodejs";

interface ParsedWeekBlock {
  numero_semana: number;
  titulo: string;
  resumen: string;
}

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

async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  const pdfParseMod = require("pdf-parse/lib/pdf-parse.js");
  const pdfParse = pdfParseMod?.default || pdfParseMod;
  const result = await pdfParse(buffer);
  return String(result?.text || "");
}

async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return String(result?.value || "");
}

function cleanLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

function detectWeekNumberFromText(raw: string): number | null {
  const match = raw.match(
    /(?:unidad\s*\d+\s*[-–/:]?\s*)?semana\s*(?:n[°º.]?|#)?\s*(\d{1,2})\b/i
  );
  if (match?.[1]) {
    const n = parseInt(match[1], 10);
    if (n >= 1 && n <= 44) return n;
  }
  return null;
}

function buildSummaryFromLines(lines: string[], subjectName: string): string {
  const cleaned = lines
    .map(cleanLine)
    .filter((l) => l.length > 2)
    .filter(
      (l) =>
        !/^(unidad educativa|ministerio de educaci|zona:\s*9|amie:|pichincha|tel[eé]fono)/i.test(
          l
        )
    );

  if (cleaned.length === 0) {
    return subjectName
      ? `Planificación microcurricular correspondiente a ${subjectName}.`
      : "Planificación microcurricular registrada.";
  }

  const priorityLines = cleaned.filter((l) =>
    /(tema|t[ií]tulo|eje|objetivo|destreza|contenido|actividad|recurso|evaluaci|indicador|estrategia|experiencia|reflexi|conceptualizaci|aplicaci)/i.test(
      l
    )
  );

  const chosen = priorityLines.length >= 2 ? priorityLines : cleaned;
  const joined = chosen.slice(0, 8).join(" • ");
  if (joined.length <= 650) return joined;
  return `${joined.slice(0, 647).trim()}...`;
}

function extractTitleFromBlock(
  headingRemainder: string,
  bodyLines: string[],
  weekNumber: number,
  fallbackTitle: string,
  subjectName: string
): string {
  const cleanRem = cleanLine(
    headingRemainder.replace(/^[\s:\-–.|/•]+/, "").replace(/^del\s+\d+.*$/i, "")
  );
  if (cleanRem.length >= 5 && !/^\d{1,2}\s*(al|de)\s*/i.test(cleanRem)) {
    return cleanRem.slice(0, 180);
  }

  for (const rawLine of bodyLines.slice(0, 12)) {
    const line = cleanLine(rawLine);
    if (!line || line.length < 4) continue;
    const topicMatch = line.match(
      /^(?:tema|t[ií]tulo|eje tem[aá]tico|unidad|experiencia de aprendizaje)\s*[:\-–]\s*(.+)$/i
    );
    if (topicMatch?.[1] && topicMatch[1].trim().length >= 3) {
      return topicMatch[1].trim().slice(0, 180);
    }
  }

  const firstGoodLine = bodyLines
    .map(cleanLine)
    .find(
      (l) =>
        l.length >= 8 &&
        l.length <= 140 &&
        !/^(docente|asignatura|curso|grado|fecha|semana|objetivo|destreza|actividades|recursos|evaluaci)/i.test(
          l
        )
    );

  if (firstGoodLine) return firstGoodLine;
  if (fallbackTitle) return fallbackTitle;
  return subjectName
    ? `Semana ${weekNumber} - ${subjectName}`
    : `Planificación Semana ${weekNumber}`;
}

function parseWeeklyCurriculum(
  rawText: string,
  fallbackTitle: string,
  fallbackWeek: number | null,
  subjectName: string,
  fileName: string
): ParsedWeekBlock[] {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim());

  const weekHeaderRegex =
    /^(?:[-•*]\s*)?(?:unidad\s*\d+\s*[-–/:]?\s*)?semana\s*(?:n[°º.]?|#)?\s*(\d{1,2})\b(.*)$/i;

  const detectedMarkers: Array<{
    lineIndex: number;
    weekNumber: number;
    remainder: string;
  }> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const m = line.match(weekHeaderRegex);
    if (m?.[1]) {
      const weekNum = parseInt(m[1], 10);
      if (weekNum >= 1 && weekNum <= 44) {
        const last = detectedMarkers[detectedMarkers.length - 1];
        if (!last || last.weekNumber !== weekNum || i - last.lineIndex > 3) {
          detectedMarkers.push({
            lineIndex: i,
            weekNumber: weekNum,
            remainder: m[2] || "",
          });
        }
      }
    }
  }

  if (detectedMarkers.length === 0) {
    const detectedWeek =
      detectWeekNumberFromText(fallbackTitle) ||
      detectWeekNumberFromText(fileName) ||
      detectWeekNumberFromText(rawText) ||
      fallbackWeek ||
      1;

    const cleanBody = lines.filter(Boolean);
    const title = extractTitleFromBlock(
      "",
      cleanBody,
      detectedWeek,
      fallbackTitle,
      subjectName
    );
    const summary = buildSummaryFromLines(cleanBody, subjectName);

    return [
      {
        numero_semana: detectedWeek,
        titulo: title,
        resumen: summary,
      },
    ];
  }

  const byWeek = new Map<number, ParsedWeekBlock>();

  for (let idx = 0; idx < detectedMarkers.length; idx++) {
    const current = detectedMarkers[idx];
    const next = detectedMarkers[idx + 1];
    const sliceEnd = next ? next.lineIndex : lines.length;
    const blockLines = lines
      .slice(current.lineIndex + 1, sliceEnd)
      .filter(Boolean);

    const title = extractTitleFromBlock(
      current.remainder,
      blockLines,
      current.weekNumber,
      detectedMarkers.length === 1 ? fallbackTitle : "",
      subjectName
    );
    const summary = buildSummaryFromLines(blockLines, subjectName);

    const existing = byWeek.get(current.weekNumber);
    if (!existing) {
      byWeek.set(current.weekNumber, {
        numero_semana: current.weekNumber,
        titulo: title,
        resumen: summary,
      });
    } else if (summary.length > existing.resumen.length) {
      byWeek.set(current.weekNumber, {
        numero_semana: current.weekNumber,
        titulo: existing.titulo || title,
        resumen: `${existing.resumen} • ${summary}`.slice(0, 650),
      });
    }
  }

  return Array.from(byWeek.values()).sort(
    (a, b) => a.numero_semana - b.numero_semana
  );
}

async function insertWeekRowWithFallback(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  docenteIds: string[],
  rowData: Record<string, any>
) {
  let payload = { ...rowData };
  let activeDocenteIdx = 0;
  payload.docente_id = docenteIds[activeDocenteIdx];

  for (let attempt = 0; attempt < 8; attempt++) {
    const { data, error } = await (supabaseAdmin as any)
      .from("planificaciones_semanas")
      .insert([payload])
      .select("*")
      .single();

    if (!error) return { data, error: null };

    const msg = String(error.message || "");
    if (
      (error.code === "23503" || /foreign key/i.test(msg)) &&
      activeDocenteIdx + 1 < docenteIds.length
    ) {
      activeDocenteIdx += 1;
      payload.docente_id = docenteIds[activeDocenteIdx];
      continue;
    }

    const colMatch =
      msg.match(/Could not find the '([^']+)' column/i) ||
      msg.match(/column "([^"]+)" of relation/i);
    if (colMatch?.[1] && colMatch[1] in payload) {
      const missingCol = colMatch[1];
      if (missingCol === "resumen" && !("contenido" in payload)) {
        payload.contenido = payload.resumen;
      }
      delete payload[missingCol];
      continue;
    }

    return { data: null, error };
  }

  return {
    data: null,
    error: new Error("No se pudo insertar la fila en planificaciones_semanas."),
  };
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (!token) {
      return NextResponse.json(
        { error: "No autenticado. Inicia sesión nuevamente." },
        { status: 401 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: authData, error: authError } =
      await supabaseAdmin.auth.getUser(token);

    if (authError || !authData?.user) {
      return NextResponse.json(
        { error: "Sesión inválida o expirada." },
        { status: 401 }
      );
    }

    const authUser = authData.user;

    let profileId = "";
    const { data: byId } = await supabaseAdmin
      .from("perfiles_usuarios")
      .select("id, rol, nombres_completos")
      .eq("id", authUser.id)
      .maybeSingle();

    if (byId?.id) {
      profileId = byId.id;
    } else {
      const { data: byAuth } = await supabaseAdmin
        .from("perfiles_usuarios")
        .select("id, rol, nombres_completos")
        .eq("auth_user_id", authUser.id)
        .maybeSingle();
      if (byAuth?.id) {
        profileId = byAuth.id;
      } else if (authUser.email) {
        const { data: byMail } = await supabaseAdmin
          .from("perfiles_usuarios")
          .select("id, rol, nombres_completos")
          .ilike("correo", authUser.email.trim())
          .maybeSingle();
        if (byMail?.id) profileId = byMail.id;
      }
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const cursoId = String(formData.get("curso_id") || "").trim() || null;
    const cursoNombre = String(formData.get("curso_nombre") || "").trim();
    const asignaturaId =
      String(formData.get("asignatura_id") || "").trim() || null;
    const asignaturaNombre = String(
      formData.get("asignatura_nombre") || ""
    ).trim();
    const tituloInput = String(formData.get("titulo") || "").trim();
    const semanaRaw = String(formData.get("semana_numero") || "").trim();
    const fallbackWeek = semanaRaw ? parseInt(semanaRaw, 10) : null;

    if (!file || file.size === 0) {
      return NextResponse.json(
        { error: "Selecciona un archivo PDF o Word (.docx)." },
        { status: 400 }
      );
    }

    const lowerName = file.name.toLowerCase();
    const isPdf =
      file.type === "application/pdf" || lowerName.endsWith(".pdf");
    const isDocx =
      file.type ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      lowerName.endsWith(".docx");

    if (!isPdf && !isDocx) {
      return NextResponse.json(
        { error: "Solo se admiten archivos .pdf o .docx." },
        { status: 400 }
      );
    }

    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: "El archivo no debe superar los 15 MB." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const safeCourse = (cursoNombre || "Curso").replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `semanales/${authUser.id}/${safeCourse}/${Date.now()}_${safeFileName}`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from("planificaciones")
      .upload(storagePath, buffer, {
        contentType: isPdf
          ? "application/pdf"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: `Error al subir archivo a Storage: ${uploadErr.message}` },
        { status: 500 }
      );
    }

    const { data: pubData } = supabaseAdmin.storage
      .from("planificaciones")
      .getPublicUrl(storagePath);
    const archivoUrl = pubData.publicUrl;

    let extractedText = "";
    try {
      extractedText = isPdf
        ? await extractTextFromPdf(buffer)
        : await extractTextFromDocx(buffer);
    } catch {
      extractedText = "";
    }

    const weeks = parseWeeklyCurriculum(
      extractedText,
      tituloInput,
      Number.isFinite(fallbackWeek as number) ? fallbackWeek : null,
      asignaturaNombre,
      file.name
    );

    const candidateDocenteIds = Array.from(
      new Set([authUser.id, profileId].filter(Boolean))
    );

    const insertedRows: any[] = [];
    for (const w of weeks) {
      const { data: row, error: insErr } = await insertWeekRowWithFallback(
        supabaseAdmin,
        candidateDocenteIds,
        {
          docente_id: authUser.id,
          curso_id: cursoId,
          asignatura_id: asignaturaId,
          curso_nombre: cursoNombre || null,
          asignatura_nombre: asignaturaNombre || null,
          numero_semana: w.numero_semana,
          titulo: w.titulo,
          resumen: w.resumen,
          archivo_url: archivoUrl,
          archivo_nombre: file.name,
          archivo_tipo: isPdf ? "pdf" : "docx",
          tema_visto: false,
          visto_en: null,
        }
      );

      if (insErr) {
        return NextResponse.json(
          { error: insErr.message || "Error guardando semana en Supabase." },
          { status: 500 }
        );
      }
      if (row) insertedRows.push(row);
    }

    return NextResponse.json({
      ok: true,
      archivo_url: archivoUrl,
      semanas_detectadas: insertedRows.length,
      semanas: insertedRows,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Error inesperado al analizar la planificación." },
      { status: 500 }
    );
  }
}
