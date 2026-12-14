import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import mammoth from "mammoth";

export const runtime = "nodejs";
export const maxDuration = 60;

interface DriveEntryItem {
  id: string;
  name: string;
  isFolder: boolean;
  href: string;
}

interface DetectedDrivePlanItem {
  drive_file_id: string;
  trimestre: string;
  numero_semana: number;
  etiqueta_semana: string;
  titulo: string;
  titulo_tema: string;
  contenido_resumen: string | null;
  archivo_url: string;
  archivo_nombre: string;
  archivo_tipo: string;
}

interface CrawlResult {
  privateFolder: boolean;
  filesFound: number;
  items: DetectedDrivePlanItem[];
}

class PrivateDriveFolderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PrivateDriveFolderError";
  }
}

function getSupabaseServerClient(token?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url) {
    throw new Error("Falta la variable de entorno NEXT_PUBLIC_SUPABASE_URL.");
  }

  if (serviceKey) {
    return createClient(url, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  if (!anonKey) {
    throw new Error(
      "Faltan variables de entorno SUPABASE_SERVICE_ROLE_KEY o NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: token
      ? {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      : undefined,
  });
}

function extractTokenFromCookieValue(rawValue: string): string | null {
  if (!rawValue) return null;
  let decoded = rawValue;
  try {
    decoded = decodeURIComponent(rawValue);
  } catch {
    decoded = rawValue;
  }

  if (decoded.startsWith("base64-")) {
    try {
      decoded = Buffer.from(decoded.slice(7), "base64").toString("utf8");
    } catch {
      return null;
    }
  }

  if (decoded.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(decoded);
      if (typeof parsed?.access_token === "string" && parsed.access_token) {
        return parsed.access_token;
      }
    } catch {
      return null;
    }
  }

  if (decoded.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(decoded);
      if (Array.isArray(parsed) && typeof parsed[0] === "string" && parsed[0]) {
        return parsed[0];
      }
    } catch {
      return null;
    }
  }

  if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(decoded.trim())) {
    return decoded.trim();
  }

  return null;
}

function extractAccessToken(req: NextRequest): string {
  const authHeader = req.headers.get("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  const allCookies = req.cookies.getAll();
  const directToken = req.cookies.get("sb-access-token")?.value;
  if (directToken) {
    return directToken.trim();
  }

  const chunkGroups = new Map<string, Array<{ index: number; value: string }>>();
  for (const cookie of allCookies) {
    const chunkMatch = cookie.name.match(/^(sb-.+-auth-token)(?:\.(\d+))?$/);
    if (chunkMatch) {
      const baseName = chunkMatch[1];
      const idx = chunkMatch[2] ? parseInt(chunkMatch[2], 10) : 0;
      const list = chunkGroups.get(baseName) || [];
      list.push({ index: idx, value: cookie.value });
      chunkGroups.set(baseName, list);
    }
  }

  for (const [, parts] of Array.from(chunkGroups.entries())) {
    parts.sort((a, b) => a.index - b.index);
    const combined = parts.map((p) => p.value).join("");
    const extracted = extractTokenFromCookieValue(combined);
    if (extracted) return extracted;
  }

  return "";
}

function extractDriveFolderId(url: string | null | undefined): string | null {
  const raw = (url || "").trim();
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      const idParam = parsed.searchParams.get("id");
      if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam.trim())) {
        return idParam.trim();
      }
      const pathMatch = parsed.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
      if (pathMatch?.[1]) return pathMatch[1];
    } catch {
    }
  }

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

function normalizeText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function shouldSkipFolder(folderName: string): boolean {
  const norm = normalizeText(folderName);
  return /(^|\b)(notas|calificaciones|asistencia|nomina|listas|horarios|actas|fotos|imagenes|evaluaciones)(\b|$)/i.test(
    norm
  );
}

function isSupportedPlanFile(fileName: string, href: string): boolean {
  if (/\.docx?$/i.test(fileName) || /\.pdf$/i.test(fileName)) return true;
  if (/docs\.google\.com\/document\//i.test(href)) return true;
  if (
    /drive\.google\.com\/file\/d\//i.test(href) &&
    !/\.(jpg|jpeg|png|webp|gif|mp4|mov|zip|rar|xlsx|xls|csv|pptx|ppt)$/i.test(
      fileName
    )
  ) {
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

function detectWeekFromFilename(fileName: string): number | null {
  const m = fileName.match(
    /(?:semana|sem)\s*(?:n[°º.]?|#)?\s*(\d{1,2})\b|\bS(\d{1,2})\b/i
  );
  const rawNum = m?.[1] || m?.[2];
  if (rawNum) {
    const n = parseInt(rawNum, 10);
    if (n >= 1 && n <= 44) return n;
  }
  return null;
}

function isMonthlyConsolidatedFilename(fileName: string): boolean {
  const norm = normalizeText(fileName);
  if (norm.includes("planificaciones de") || norm.includes("planificacion de")) {
    return true;
  }
  return /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|mensual)\b/i.test(
    norm
  );
}

function resolveTrimestreFromText(raw: string): string | null {
  const norm = normalizeText(raw);
  if (
    norm.includes("primer") ||
    norm.includes("trimestre 1") ||
    /\b1\s*(er|ro)?\s*trim/i.test(norm) ||
    /\b1(er|ro)?\b/.test(norm)
  ) {
    return "Primer Trimestre";
  }
  if (
    norm.includes("segundo") ||
    norm.includes("trimestre 2") ||
    /\b2\s*(do)?\s*trim/i.test(norm) ||
    /\b2(do)?\b/.test(norm)
  ) {
    return "Segundo Trimestre";
  }
  if (
    norm.includes("tercer") ||
    norm.includes("trimestre 3") ||
    /\b3\s*(er|ro)?\s*trim/i.test(norm) ||
    /\b3(er|ro)?\b/.test(norm)
  ) {
    return "Tercer Trimestre";
  }
  return null;
}

function resolveTrimestreLabel(
  folderTrail: string[],
  fileName?: string
): string {
  for (let i = folderTrail.length - 1; i >= 0; i--) {
    const matched = resolveTrimestreFromText(folderTrail[i]);
    if (matched) return matched;
  }

  if (fileName) {
    const fromFile = resolveTrimestreFromText(fileName);
    if (fromFile) return fromFile;
  }

  for (let i = folderTrail.length - 1; i >= 0; i--) {
    const raw = folderTrail[i].trim();
    const norm = normalizeText(raw);
    if (raw && !norm.startsWith("planificacion")) {
      return raw;
    }
  }

  return "General";
}

function extractSubjectLabel(cleanName: string, trimestre: string): string {
  let label = cleanName
    .replace(/\b(?:primer|segundo|tercer)\s*trim(?:estre|restre)?\b/gi, " ")
    .replace(/\b[123]\s*(?:er|ro|do)?\s*trim(?:estre|restre)?\b/gi, " ")
    .replace(/\btrim(?:estre|restre)?\s*[123]\b/gi, " ")
    .replace(/\bplanificaci[oó]n(?:es)?\b/gi, " ")
    .replace(/\bmicrocurricular(?:es)?\b/gi, " ")
    .replace(/[-_–—]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!label) {
    return trimestre !== "General" ? trimestre : cleanName.slice(0, 32);
  }

  const norm = normalizeText(label);
  if (norm === "ccnn" || norm.includes("ciencias naturales")) return "CCNN";
  if (norm.includes("lengua")) return "Lengua";
  if (norm.includes("matematica")) return "Matemáticas";
  if (norm.includes("sociales")) return "Sociales";
  if (norm === "eca" || norm.includes("artistica")) return "ECA";
  if (norm.includes("educacion fisica") || norm === "ef") return "Ed. Física";
  if (norm.includes("ingles")) return "Inglés";

  return label.length > 32 ? `${label.slice(0, 29).trim()}...` : label;
}

async function listFolderViaApiV3(
  folderId: string,
  apiKey: string,
  isRoot = false
): Promise<DriveEntryItem[]> {
  const items: DriveEntryItem[] = [];
  let pageToken = "";

  do {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const fields = encodeURIComponent(
      "nextPageToken,files(id,name,mimeType,webViewLink)"
    );
    const tokenParam = pageToken
      ? `&pageToken=${encodeURIComponent(pageToken)}`
      : "";
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=100&key=${encodeURIComponent(
      apiKey
    )}${tokenParam}`;

    const res = await fetch(url, { cache: "no-store" });
    if (isRoot && (res.status === 401 || res.status === 403 || res.status === 404)) {
      throw new PrivateDriveFolderError(
        "La carpeta de Drive está en modo privado. Cámbiala a Cualquier persona con el enlace (Lector)."
      );
    }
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
  folderId: string,
  isRoot = false
): Promise<DriveEntryItem[]> {
  const url = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(
    folderId
  )}#list`;
  const res = await fetch(url, {
    cache: "no-store",
    redirect: "follow",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });

  const finalUrl = String(res.url || "");
  const redirectedToLogin =
    /accounts\.google\.com/i.test(finalUrl) ||
    /ServiceLogin/i.test(finalUrl);

  if (
    isRoot &&
    (redirectedToLogin ||
      res.status === 401 ||
      res.status === 403 ||
      res.status === 404)
  ) {
    throw new PrivateDriveFolderError(
      "La carpeta de Drive está en modo privado. Cámbiala a Cualquier persona con el enlace (Lector)."
    );
  }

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

  if (
    isRoot &&
    entries.length === 0 &&
    (/accounts\.google\.com/i.test(html) ||
      /ServiceLogin/i.test(html) ||
      /You need access|Solicitar acceso/i.test(html))
  ) {
    throw new PrivateDriveFolderError(
      "La carpeta de Drive está en modo privado. Cámbiala a Cualquier persona con el enlace (Lector)."
    );
  }

  return entries;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadDriveFileBuffer(
  driveFileId: string,
  fileType: string
): Promise<Buffer | null> {
  const downloadUrl =
    fileType === "gdoc"
      ? `https://docs.google.com/document/d/${driveFileId}/export?format=docx`
      : `https://drive.google.com/uc?export=download&id=${driveFileId}`;

  try {
    const res = await fetchWithTimeout(
      downloadUrl,
      {
        cache: "no-store",
        redirect: "follow",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      },
      8000
    );
    if (!res.ok) return null;

    const contentType = String(res.headers.get("content-type") || "").toLowerCase();
    const contentLength = Number(res.headers.get("content-length") || 0);
    if (contentLength > 20 * 1024 * 1024) return null;

    if (contentType.includes("text/html")) {
      const html = await res.text();
      const confirmMatch = html.match(/confirm=([0-9A-Za-z_-]+)/);
      const uuidMatch = html.match(/uuid=([0-9A-Za-z_-]+)/);
      if (!confirmMatch) return null;
      const confirmedUrl = `https://drive.usercontent.google.com/download?id=${driveFileId}&export=download&confirm=${
        confirmMatch[1]
      }${uuidMatch ? `&uuid=${uuidMatch[1]}` : ""}`;
      const res2 = await fetchWithTimeout(
        confirmedUrl,
        {
          cache: "no-store",
          redirect: "follow",
        },
        8000
      );
      if (!res2.ok) return null;
      const ab2 = await res2.arrayBuffer();
      if (ab2.byteLength > 20 * 1024 * 1024) return null;
      return Buffer.from(ab2);
    }

    const ab = await res.arrayBuffer();
    if (ab.byteLength === 0 || ab.byteLength > 20 * 1024 * 1024) return null;
    return Buffer.from(ab);
  } catch {
    return null;
  }
}

async function extractTextFromBuffer(
  buffer: Buffer,
  fileType: string
): Promise<string> {
  if (fileType === "pdf") {
    const pdfParseMod = require("pdf-parse/lib/pdf-parse.js");
    const pdfParse = pdfParseMod?.default || pdfParseMod;
    const result = await pdfParse(buffer);
    return String(result?.text || "");
  }
  const result = await mammoth.extractRawText({ buffer });
  return String(result?.value || "");
}

function extractTitleFromWeekBlock(
  blockText: string,
  cleanFileName: string,
  weekNum: number
): string {
  const expMatch = blockText.match(
    /Nombre\s+de\s+la\s+experiencia\s+de\s+aprendizaje\s*[:\-]?\s*([^\n\r]+)/i
  );
  if (expMatch?.[1]) {
    const candidate = expMatch[1]
      .replace(
        /\s*(Grupo\s+de\s+edad|N[°º.]?\s*de\s*ni[ñn]os|Tiempo\s+estimado|Fecha\s+de\s+inicio|Descripci[oó]n\s+general).*$/i,
        ""
      )
      .replace(/\s+/g, " ")
      .trim();
    if (candidate.length >= 3) {
      return candidate.slice(0, 160);
    }
  }

  const lines = blockText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    if (/experiencia\s+de\s+aprendizaje/i.test(lines[i])) {
      const nextLine = lines[i + 1];
      if (
        nextLine &&
        nextLine.length >= 3 &&
        !/^(grupo|tiempo|fecha|descripcion|objetivo|elemento)/i.test(
          normalizeText(nextLine)
        )
      ) {
        return nextLine.slice(0, 160);
      }
    }
  }

  return `${cleanFileName} - Semana ${weekNum}`;
}

function extractSummaryFromWeekBlock(blockText: string): string {
  const lines = blockText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 2);

  const highlights: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (
      /^(fecha\s+de\s+inicio|fecha\s+de\s+finalizaci[oó]n|objetivo|objetivos\s+de\s+aprendizaje|elemento\s+integrador)/i.test(
        normalizeText(line)
      )
    ) {
      if (line.length < 28 && lines[i + 1]) {
        highlights.push(`${line} ${lines[i + 1]}`);
      } else {
        highlights.push(line);
      }
    }
    if (highlights.length >= 4) break;
  }

  const combined =
    highlights.length > 0
      ? highlights.join(" • ")
      : lines.slice(0, 4).join(" • ");

  if (!combined) return "";
  if (combined.length <= 320) return combined;
  return `${combined.slice(0, 317).trim()}...`;
}

function parseConsolidatedDocumentWeeks(
  rawText: string,
  driveFileId: string,
  trimestre: string,
  fileName: string,
  fileType: string
): DetectedDrivePlanItem[] {
  const cleanName = stripFileExtension(fileName) || fileName;
  const previewUrl = `https://drive.google.com/file/d/${driveFileId}/preview`;
  const normalizedInput = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  const weekPatterns =
    /(?:No\.\s*SEMANA|N[°º]\s*SEMANA|SEMANA\s*(?:N[°ºo.]?)?)\s*:?\s*(\d{1,2})\b/gi;

  const matches: Array<{ index: number; weekNum: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = weekPatterns.exec(normalizedInput)) !== null) {
    const num = parseInt(m[1], 10);
    if (num >= 1 && num <= 44) {
      const prev = matches[matches.length - 1];
      if (!prev || prev.weekNum !== num || m.index - prev.index > 80) {
        matches.push({ index: m.index, weekNum: num });
      }
    }
  }

  if (matches.length === 0) {
    return [
      {
        drive_file_id: driveFileId,
        trimestre,
        numero_semana: 0,
        etiqueta_semana: "Consolidado",
        titulo: cleanName,
        titulo_tema: cleanName,
        contenido_resumen: extractSummaryFromWeekBlock(normalizedInput) || null,
        archivo_url: previewUrl,
        archivo_nombre: fileName,
        archivo_tipo: fileType,
      },
    ];
  }

  const byWeek = new Map<number, DetectedDrivePlanItem>();

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const next = matches[i + 1];
    const sliceStart = Math.max(0, current.index - 220);
    const sliceEnd = next ? next.index : normalizedInput.length;
    const blockText = normalizedInput.slice(sliceStart, sliceEnd);

    const tituloTema = extractTitleFromWeekBlock(
      blockText,
      cleanName,
      current.weekNum
    );
    const resumen = extractSummaryFromWeekBlock(blockText);

    if (!byWeek.has(current.weekNum)) {
      byWeek.set(current.weekNum, {
        drive_file_id: driveFileId,
        trimestre,
        numero_semana: current.weekNum,
        etiqueta_semana: `Semana ${current.weekNum}`,
        titulo: tituloTema,
        titulo_tema: tituloTema,
        contenido_resumen: resumen || null,
        archivo_url: previewUrl,
        archivo_nombre: fileName,
        archivo_tipo: fileType,
      });
    }
  }

  return Array.from(byWeek.values()).sort(
    (a, b) => a.numero_semana - b.numero_semana
  );
}

async function crawlDriveFolder(
  rootFolderId: string,
  apiKey?: string
): Promise<CrawlResult> {
  const visitedFolders = new Set<string>();
  const rawFiles: Array<{
    driveFileId: string;
    name: string;
    href: string;
    trimestre: string;
  }> = [];
  const seenFileIds = new Set<string>();

  async function walk(
    folderId: string,
    depth: number,
    folderTrail: string[]
  ) {
    if (depth > 5 || visitedFolders.has(folderId)) return;
    visitedFolders.add(folderId);

    const isRoot = depth === 0;
    const children = apiKey
      ? await listFolderViaApiV3(folderId, apiKey, isRoot)
      : await listFolderViaEmbeddedHtml(folderId, isRoot);

    for (const entry of children) {
      if (entry.isFolder) {
        if (depth < 5 && !shouldSkipFolder(entry.name)) {
          await walk(entry.id, depth + 1, [...folderTrail, entry.name]);
        }
      } else if (
        isSupportedPlanFile(entry.name, entry.href) &&
        !seenFileIds.has(entry.id)
      ) {
        seenFileIds.add(entry.id);
        rawFiles.push({
          driveFileId: entry.id,
          name: entry.name,
          href: entry.href,
          trimestre: resolveTrimestreLabel(folderTrail, entry.name),
        });
      }
    }
  }

  try {
    await walk(rootFolderId, 0, []);
  } catch (err) {
    if (err instanceof PrivateDriveFolderError) {
      return { privateFolder: true, filesFound: 0, items: [] };
    }
    throw err;
  }

  const allItems: DetectedDrivePlanItem[] = [];
  const typeCIndexByTrimestre = new Map<string, number>();

  for (const file of rawFiles) {
    const fileType = detectFileType(file.name, file.href);
    const cleanName = stripFileExtension(file.name) || file.name;
    const previewUrl = `https://drive.google.com/file/d/${file.driveFileId}/preview`;
    const filenameWeek = detectWeekFromFilename(file.name);

    if (filenameWeek !== null) {
      allItems.push({
        drive_file_id: file.driveFileId,
        trimestre: file.trimestre,
        numero_semana: filenameWeek,
        etiqueta_semana: `Semana ${filenameWeek}`,
        titulo: cleanName,
        titulo_tema: cleanName,
        contenido_resumen: null,
        archivo_url: previewUrl,
        archivo_nombre: file.name,
        archivo_tipo: fileType,
      });
      continue;
    }

    if (isMonthlyConsolidatedFilename(file.name)) {
      const buffer = await downloadDriveFileBuffer(file.driveFileId, fileType);
      if (!buffer) {
        allItems.push({
          drive_file_id: file.driveFileId,
          trimestre: file.trimestre,
          numero_semana: 0,
          etiqueta_semana: "Consolidado",
          titulo: cleanName,
          titulo_tema: cleanName,
          contenido_resumen: null,
          archivo_url: previewUrl,
          archivo_nombre: file.name,
          archivo_tipo: fileType,
        });
        continue;
      }

      try {
        const text = await extractTextFromBuffer(buffer, fileType);
        const parsedWeeks = parseConsolidatedDocumentWeeks(
          text,
          file.driveFileId,
          file.trimestre,
          file.name,
          fileType
        );
        allItems.push(...parsedWeeks);
      } catch {
        allItems.push({
          drive_file_id: file.driveFileId,
          trimestre: file.trimestre,
          numero_semana: 0,
          etiqueta_semana: "Consolidado",
          titulo: cleanName,
          titulo_tema: cleanName,
          contenido_resumen: null,
          archivo_url: previewUrl,
          archivo_nombre: file.name,
          archivo_tipo: fileType,
        });
      }
      continue;
    }

    const nextSeq = (typeCIndexByTrimestre.get(file.trimestre) || 0) + 1;
    typeCIndexByTrimestre.set(file.trimestre, nextSeq);
    const subjectLabel = extractSubjectLabel(cleanName, file.trimestre);

    allItems.push({
      drive_file_id: file.driveFileId,
      trimestre: file.trimestre,
      numero_semana: nextSeq,
      etiqueta_semana: subjectLabel,
      titulo: cleanName,
      titulo_tema: cleanName,
      contenido_resumen: null,
      archivo_url: previewUrl,
      archivo_nombre: file.name,
      archivo_tipo: fileType,
    });
  }

  return {
    privateFolder: false,
    filesFound: rawFiles.length,
    items: allItems.sort((a, b) => a.numero_semana - b.numero_semana),
  };
}

async function resolveTeacherRows(
  supabaseClient: ReturnType<typeof getSupabaseServerClient>,
  candidateIds: string[]
): Promise<{ rows: any[]; error: any }> {
  const { data, error } = await (supabaseClient as any)
    .from("planificaciones_semanas")
    .select("*")
    .in("docente_id", candidateIds)
    .order("numero_semana", { ascending: true })
    .order("created_at", { ascending: true });
  return { rows: Array.isArray(data) ? data : [], error };
}

async function saveSingleFileFallback(
  supabaseClient: ReturnType<typeof getSupabaseServerClient>,
  docenteIds: string[],
  existingRow: any | undefined,
  baseFields: Record<string, any>
) {
  const payload: Record<string, any> = { ...baseFields };
  if (!existingRow) {
    payload.tema_visto = false;
    payload.visto_en = null;
  }

  let docenteIdx = 0;
  payload.docente_id = existingRow?.docente_id || docenteIds[docenteIdx];

  for (let attempt = 0; attempt < 12; attempt++) {
    const query = existingRow
      ? (supabaseClient as any)
          .from("planificaciones_semanas")
          .update(payload)
          .eq("id", existingRow.id)
      : (supabaseClient as any)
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

async function resolveProfileByAuthUser(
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

export async function POST(req: NextRequest) {
  try {
    const token = extractAccessToken(req);

    if (!token) {
      return NextResponse.json(
        {
          ok: false,
          status: "unauthorized",
          synced: 0,
          error: "No autenticado. Inicia sesión nuevamente.",
        },
        { status: 401 }
      );
    }

    const supabaseClient = getSupabaseServerClient(token);
    const { data: authData, error: authErr } =
      await supabaseClient.auth.getUser(token);

    if (authErr || !authData?.user) {
      return NextResponse.json(
        {
          ok: false,
          status: "unauthorized",
          synced: 0,
          error: "Sesión inválida o expirada.",
        },
        { status: 401 }
      );
    }

    const authUser = authData.user;
    const callerProfile = await resolveProfileByAuthUser(
      supabaseClient,
      authUser.id,
      authUser.email
    );
    const callerRole = String(
      callerProfile?.rol || authUser.user_metadata?.rol || ""
    )
      .trim()
      .toLowerCase();

    const body = await req.json().catch(() => ({}));
    const requestedDocenteId =
      typeof body?.docente_id === "string" && body.docente_id.trim()
        ? body.docente_id.trim()
        : null;

    let targetProfile: any = callerProfile;
    let candidateDocenteIds: string[] = Array.from(
      new Set([callerProfile?.id, authUser.id].filter(Boolean))
    ) as string[];

    const isDirectorOrAdmin =
      callerRole === "directora" ||
      callerRole === "admin" ||
      callerRole === "rectorado";

    if (requestedDocenteId && isDirectorOrAdmin) {
      const { data: byDocId } = await supabaseClient
        .from("perfiles_usuarios")
        .select("*")
        .eq("id", requestedDocenteId)
        .maybeSingle();

      if (!byDocId) {
        return NextResponse.json(
          {
            ok: false,
            status: "not_found",
            synced: 0,
            error: "No se encontró el perfil del docente solicitado.",
          },
          { status: 404 }
        );
      }

      targetProfile = byDocId;
      candidateDocenteIds = [String(byDocId.id)];
    }

    const driveUrl = String(targetProfile?.carpeta_drive_url || "").trim();
    const folderId = extractDriveFolderId(driveUrl);

    if (!folderId) {
      return NextResponse.json(
        {
          ok: false,
          status: "no_folder",
          synced: 0,
          error:
            "El docente aún no tiene una carpeta de Google Drive vinculada.",
        },
        { status: 400 }
      );
    }

    const cursoId =
      typeof body?.curso_id === "string" && body.curso_id.trim()
        ? body.curso_id.trim()
        : null;
    const cursoNombre =
      typeof body?.curso_nombre === "string" && body.curso_nombre.trim()
        ? body.curso_nombre.trim()
        : null;

    const apiKey = process.env.GOOGLE_DRIVE_API_KEY?.trim() || undefined;
    const crawlResult = await crawlDriveFolder(folderId, apiKey);

    if (crawlResult.privateFolder) {
      return NextResponse.json(
        {
          ok: false,
          status: "private_folder",
          synced: 0,
          error:
            "La carpeta de Drive está en modo privado. Cámbiala a Cualquier persona con el enlace (Lector).",
        },
        { status: 403 }
      );
    }

    const detectedItems = crawlResult.items;

    const { rows: existingRows } = await resolveTeacherRows(
      supabaseClient,
      candidateDocenteIds
    );

    const existingByCompositeKey = new Map<string, any>();
    for (const row of existingRows) {
      if (row.drive_file_id !== null && row.drive_file_id !== undefined) {
        const key = `${String(row.drive_file_id)}::${Number(row.numero_semana ?? 0)}`;
        existingByCompositeKey.set(key, row);
      }
    }

    const preferredDocenteId =
      existingRows[0]?.docente_id || candidateDocenteIds[0];

    let totalGuardados = 0;

    for (const item of detectedItems) {
      const compositeKey = `${item.drive_file_id}::${item.numero_semana}`;
      const existing = existingByCompositeKey.get(compositeKey);

      const commonFields: Record<string, any> = {
        docente_id: existing?.docente_id || preferredDocenteId,
        drive_file_id: item.drive_file_id,
        curso_id: existing?.curso_id || cursoId,
        curso_nombre: existing?.curso_nombre || cursoNombre,
        trimestre: item.trimestre,
        numero_semana: item.numero_semana,
        etiqueta_semana: item.etiqueta_semana,
        titulo: item.titulo,
        titulo_tema: item.titulo_tema,
        contenido_resumen: item.contenido_resumen,
        resumen:
          item.contenido_resumen ||
          `Planificación ${item.etiqueta_semana} • ${item.trimestre} (${item.archivo_nombre})`,
        archivo_url: item.archivo_url,
        archivo_nombre: item.archivo_nombre,
        archivo_tipo: item.archivo_tipo,
      };

      let usedUpsert = false;
      const upsertPayload = existing
        ? commonFields
        : { ...commonFields, tema_visto: false, visto_en: null };

      const { error: upsertErr } = await (supabaseClient as any)
        .from("planificaciones_semanas")
        .upsert([upsertPayload], {
          onConflict: "docente_id,drive_file_id,numero_semana",
        });

      if (!upsertErr) {
        usedUpsert = true;
        totalGuardados += 1;
      }

      if (!usedUpsert) {
        const fallbackRes = await saveSingleFileFallback(
          supabaseClient,
          candidateDocenteIds,
          existing,
          commonFields
        );
        if (!fallbackRes.error) {
          totalGuardados += 1;
        }
      }
    }

    const { rows: updatedRows, error: finalErr } = await resolveTeacherRows(
      supabaseClient,
      candidateDocenteIds
    );
    if (finalErr) throw finalErr;

    return NextResponse.json({
      ok: true,
      status: "synced",
      synced: totalGuardados,
      filesFound: crawlResult.filesFound,
      synced_count: totalGuardados,
      semanas: updatedRows,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        ok: false,
        status: "error",
        synced: 0,
        error:
          err?.message ||
          "Error inesperado al sincronizar planificaciones desde Google Drive.",
      },
      { status: 500 }
    );
  }
}
