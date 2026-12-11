import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

interface DriveEntryItem {
  id: string;
  name: string;
  isFolder: boolean;
  href: string;
}

interface DetectedDrivePlanFile {
  drive_file_id: string;
  trimestre: string;
  numero_semana: number;
  etiqueta_semana: string;
  titulo: string;
  titulo_tema: string;
  archivo_url: string;
  archivo_nombre: string;
  archivo_tipo: string;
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

function extractDriveFolderId(url: string | null | undefined): string | null {
  const raw = (url || "").trim();
  if (!raw) return null;
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch?.[1]) return folderMatch[1];
  const idMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idMatch?.[1]) return idMatch[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(raw)) return raw;
  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .trim();
}

function isRelevantPlanningFolder(folderName: string): boolean {
  return /planificaci[oó]n|trimestre|quimestre|semana|unidad|microplanificaci[oó]n/i.test(
    folderName
  );
}

function isSupportedPlanFile(fileName: string, href: string): boolean {
  if (/\.docx?$/i.test(fileName) || /\.pdf$/i.test(fileName)) return true;
  if (/docs\.google\.com\/document\//i.test(href)) return true;
  if (/drive\.google\.com\/file\/d\//i.test(href) && !/\.(jpg|jpeg|png|webp|mp4|zip|rar)$/i.test(fileName)) {
    return true;
  }
  return false;
}

function detectFileType(fileName: string, href: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".doc")) return "doc";
  if (/docs\.google\.com\/document/i.test(href)) return "gdoc";
  return "docx";
}

function stripFileExtension(fileName: string): string {
  return fileName.replace(/\.(docx|doc|pdf)$/i, "").trim();
}

function detectWeekNumber(fileName: string, fallbackIndex: number): number {
  const m = fileName.match(
    /(?:semana|sem)\s*(?:n[°º.]?|#)?\s*(\d{1,2})\b/i
  );
  if (m?.[1]) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 44) return n;
  }
  const anyNum = fileName.match(/\b(\d{1,2})\b/);
  if (anyNum?.[1]) {
    const n = parseInt(anyNum[1], 10);
    if (n >= 1 && n <= 44) return n;
  }
  return fallbackIndex;
}

function resolveTrimestreLabel(folderTrail: string[]): string {
  for (let i = folderTrail.length - 1; i >= 0; i--) {
    const name = folderTrail[i].trim();
    if (/trimestre|quimestre/i.test(name)) {
      return name;
    }
  }
  for (let i = folderTrail.length - 1; i >= 0; i--) {
    const name = folderTrail[i].trim();
    if (name && !/^planificaci[oó]n/i.test(name)) {
      return name;
    }
  }
  return "General";
}

async function listFolderViaApiV3(
  folderId: string,
  apiKey: string
): Promise<DriveEntryItem[]> {
  const items: DriveEntryItem[] = [];
  let pageToken = "";

  do {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const fields = encodeURIComponent(
      "nextPageToken,files(id,name,mimeType,webViewLink)"
    );
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=100&key=${encodeURIComponent(
      apiKey
    )}${tokenParam}`;

    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) break;
    const json = await res.json();
    const files = Array.isArray(json.files) ? json.files : [];
    for (const f of files) {
      const isFolder = f.mimeType === "application/vnd.google-apps.folder";
      items.push({
        id: String(f.id),
        name: String(f.name || "Archivo"),
        isFolder,
        href: isFolder
          ? `https://drive.google.com/drive/folders/${f.id}`
          : String(
              f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`
            ),
      });
    }
    pageToken = json.nextPageToken || "";
  } while (pageToken);

  return items;
}

async function listFolderViaEmbeddedHtml(
  folderId: string
): Promise<DriveEntryItem[]> {
  const url = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(
    folderId
  )}#list`;
  const res = await fetch(url, {
    cache: "no-store",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  if (!res.ok) return [];
  const html = await res.text();

  const entries: DriveEntryItem[] = [];
  const regex =
    /<div class="flip-entry" id="entry-([^"]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?<div class="flip-entry-title">([\s\S]*?)<\/div>/gi;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const id = decodeHtmlEntities(match[1]);
    const href = decodeHtmlEntities(match[2]);
    const name = decodeHtmlEntities(match[3].replace(/<[^>]+>/g, ""));
    const isFolder = /\/folders\//i.test(href);
    if (id && name) {
      entries.push({ id, name, isFolder, href });
    }
  }

  return entries;
}

async function crawlDriveFolder(
  rootFolderId: string,
  apiKey?: string
): Promise<DetectedDrivePlanFile[]> {
  const visitedFolders = new Set<string>();
  const collectedFiles = new Map<string, DetectedDrivePlanFile>();
  let fallbackOrder = 1;

  async function walk(
    folderId: string,
    depth: number,
    folderTrail: string[]
  ) {
    if (depth > 3 || visitedFolders.has(folderId)) return;
    visitedFolders.add(folderId);

    const children = apiKey
      ? await listFolderViaApiV3(folderId, apiKey)
      : await listFolderViaEmbeddedHtml(folderId);

    for (const entry of children) {
      if (entry.isFolder) {
        if (depth < 3 && isRelevantPlanningFolder(entry.name)) {
          await walk(entry.id, depth + 1, [...folderTrail, entry.name]);
        }
      } else if (isSupportedPlanFile(entry.name, entry.href)) {
        const weekNum = detectWeekNumber(entry.name, fallbackOrder++);
        const cleanTitle = stripFileExtension(entry.name) || `Semana ${weekNum}`;
        const trimestre = resolveTrimestreLabel(folderTrail);
        if (!collectedFiles.has(entry.id)) {
          collectedFiles.set(entry.id, {
            drive_file_id: entry.id,
            trimestre,
            numero_semana: weekNum,
            etiqueta_semana: `Semana ${weekNum}`,
            titulo: cleanTitle,
            titulo_tema: cleanTitle,
            archivo_url: `https://drive.google.com/file/d/${entry.id}/preview`,
            archivo_nombre: entry.name,
            archivo_tipo: detectFileType(entry.name, entry.href),
          });
        }
      }
    }
  }

  await walk(rootFolderId, 0, []);
  return Array.from(collectedFiles.values()).sort(
    (a, b) => a.numero_semana - b.numero_semana
  );
}

async function resolveTeacherRows(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  candidateIds: string[]
): Promise<{ rows: any[]; error: any }> {
  const { data, error } = await (supabaseAdmin as any)
    .from("planificaciones_semanas")
    .select("*")
    .in("docente_id", candidateIds)
    .order("numero_semana", { ascending: true })
    .order("created_at", { ascending: true });
  return { rows: Array.isArray(data) ? data : [], error };
}

async function saveSingleFileFallback(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  docenteIds: string[],
  existingRow: any | undefined,
  baseFields: Record<string, any>
) {
  let payload: Record<string, any> = { ...baseFields };
  if (!existingRow) {
    payload.tema_visto = false;
    payload.visto_en = null;
  }

  let docenteIdx = 0;
  payload.docente_id = existingRow?.docente_id || docenteIds[docenteIdx];

  for (let attempt = 0; attempt < 10; attempt++) {
    const query = existingRow
      ? (supabaseAdmin as any)
          .from("planificaciones_semanas")
          .update(payload)
          .eq("id", existingRow.id)
      : (supabaseAdmin as any)
          .from("planificaciones_semanas")
          .insert([payload]);

    const { error } = await query;
    if (!error) return { error: null };

    const msg = String(error.message || "");
    if (
      !existingRow &&
      (error.code === "23503" || /foreign key/i.test(msg)) &&
      docenteIdx + 1 < docenteIds.length
    ) {
      docenteIdx += 1;
      payload.docente_id = docenteIds[docenteIdx];
      continue;
    }

    const colMatch =
      msg.match(/Could not find the '([^']+)' column/i) ||
      msg.match(/column "([^"]+)" of relation/i);
    if (colMatch?.[1] && colMatch[1] in payload) {
      delete payload[colMatch[1]];
      continue;
    }

    return { error };
  }

  return { error: null };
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
    const { data: authData, error: authErr } =
      await supabaseAdmin.auth.getUser(token);

    if (authErr || !authData?.user) {
      return NextResponse.json(
        { error: "Sesión inválida o expirada." },
        { status: 401 }
      );
    }

    const authUser = authData.user;

    let profile: any = null;
    const { data: byId } = await supabaseAdmin
      .from("perfiles_usuarios")
      .select("*")
      .eq("id", authUser.id)
      .maybeSingle();

    if (byId) {
      profile = byId;
    } else {
      const { data: byAuth } = await supabaseAdmin
        .from("perfiles_usuarios")
        .select("*")
        .eq("auth_user_id", authUser.id)
        .maybeSingle();
      if (byAuth) {
        profile = byAuth;
      } else if (authUser.email) {
        const { data: byMail } = await supabaseAdmin
          .from("perfiles_usuarios")
          .select("*")
          .ilike("correo", authUser.email.trim())
          .maybeSingle();
        if (byMail) profile = byMail;
      }
    }

    const driveUrl = String(profile?.carpeta_drive_url || "").trim();
    const folderId = extractDriveFolderId(driveUrl);

    if (!folderId) {
      return NextResponse.json(
        {
          error:
            "El docente autenticado aún no tiene una carpeta de Google Drive vinculada.",
        },
        { status: 400 }
      );
    }

    const candidateDocenteIds = Array.from(
      new Set([authUser.id, profile?.id].filter(Boolean))
    ) as string[];

    const body = await req.json().catch(() => ({}));
    const cursoId =
      typeof body?.curso_id === "string" && body.curso_id.trim()
        ? body.curso_id.trim()
        : null;
    const cursoNombre =
      typeof body?.curso_nombre === "string" && body.curso_nombre.trim()
        ? body.curso_nombre.trim()
        : null;

    const apiKey = process.env.GOOGLE_DRIVE_API_KEY?.trim() || undefined;
    const detectedFiles = await crawlDriveFolder(folderId, apiKey);

    const { rows: existingRows } = await resolveTeacherRows(
      supabaseAdmin,
      candidateDocenteIds
    );
    const existingByDriveId = new Map<string, any>();
    for (const row of existingRows) {
      if (row.drive_file_id) {
        existingByDriveId.set(String(row.drive_file_id), row);
      }
    }

    const preferredDocenteId =
      existingRows[0]?.docente_id || candidateDocenteIds[0];

    for (const file of detectedFiles) {
      const existing = existingByDriveId.get(file.drive_file_id);
      const commonFields: Record<string, any> = {
        docente_id: existing?.docente_id || preferredDocenteId,
        drive_file_id: file.drive_file_id,
        curso_id: existing?.curso_id || cursoId,
        curso_nombre: existing?.curso_nombre || cursoNombre,
        trimestre: file.trimestre,
        numero_semana: file.numero_semana,
        etiqueta_semana: file.etiqueta_semana,
        titulo: file.titulo,
        titulo_tema: file.titulo_tema,
        resumen: `Planificación ${file.etiqueta_semana} • ${file.trimestre} (${file.archivo_nombre})`,
        archivo_url: file.archivo_url,
        archivo_nombre: file.archivo_nombre,
        archivo_tipo: file.archivo_tipo,
      };

      let usedUpsert = false;
      if (!existing) {
        const upsertPayload = {
          ...commonFields,
          tema_visto: false,
          visto_en: null,
        };
        const { error: upsertErr } = await (supabaseAdmin as any)
          .from("planificaciones_semanas")
          .upsert([upsertPayload], {
            onConflict: "docente_id,drive_file_id",
          });
        if (!upsertErr) {
          usedUpsert = true;
        }
      } else {
        const { error: upsertErr } = await (supabaseAdmin as any)
          .from("planificaciones_semanas")
          .upsert([commonFields], {
            onConflict: "docente_id,drive_file_id",
          });
        if (!upsertErr) {
          usedUpsert = true;
        }
      }

      if (!usedUpsert) {
        await saveSingleFileFallback(
          supabaseAdmin,
          candidateDocenteIds,
          existing,
          commonFields
        );
      }
    }

    const { rows: updatedRows, error: finalErr } = await resolveTeacherRows(
      supabaseAdmin,
      candidateDocenteIds
    );
    if (finalErr) throw finalErr;

    return NextResponse.json({
      ok: true,
      synced_count: detectedFiles.length,
      semanas: updatedRows,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        error:
          err?.message ||
          "Error inesperado al sincronizar planificaciones desde Google Drive.",
      },
      { status: 500 }
    );
  }
}
