import * as XLSX from "xlsx";
import mammoth from "mammoth";

export interface ParsedHorarioBlock {
  curso_nombre: string;
  tutor_nombre: string;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
  asignatura: string;
}

function normalizeStr(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function canonicalCourseName(rawCurso: string, fallbackHint = ""): string {
  const combined = normalizeStr(`${rawCurso} ${fallbackHint}`);
  if (combined.includes("inicial 1") || combined.includes("inicial i ")) {
    return "Inicial 1";
  }
  if (combined.includes("inicial 2") || combined.includes("inicial ii")) {
    return "Inicial 2";
  }
  if (
    combined.includes("primero egb") ||
    combined.includes("1ro egb") ||
    combined.includes("1 egb") ||
    combined.includes("primer ano")
  ) {
    return "1.º EGB";
  }
  if (
    combined.includes("segundo") &&
    !combined.includes("bt") &&
    !combined.includes("bach")
  ) {
    return "2.º EGB";
  }
  if (combined.includes("2 do") || combined.includes("2do")) {
    if (!combined.includes("bt") && !combined.includes("bach")) return "2.º EGB";
  }
  if (
    (combined.includes("tercer") || combined.includes("3ro")) &&
    !combined.includes("bt") &&
    !combined.includes("bach")
  ) {
    return "3.º EGB";
  }
  if (combined.includes("cuarto")) return "4.º EGB";
  if (combined.includes("quinto")) return "5.º EGB";
  if (combined.includes("sexto")) return "6.º EGB";
  if (combined.includes("septimo") || combined.includes("7 mo") || combined.includes("7mo")) {
    return "7.º EGB";
  }
  if (combined.includes("octavo") || combined.includes("8vo")) return "8.º EGB";
  if (combined.includes("noveno") || combined.includes("9no")) return "9.º EGB";
  if (combined.includes("decimo") || combined.includes("10mo")) return "10.º EGB";
  if (
    (combined.includes("1") || combined.includes("primer")) &&
    (combined.includes("bt") || combined.includes("bach") || combined.includes("bgu"))
  ) {
    return "1.º BT";
  }
  if (
    (combined.includes("2") || combined.includes("segundo")) &&
    (combined.includes("bt") || combined.includes("bach") || combined.includes("bgu"))
  ) {
    return "2.º BT";
  }
  if (
    (combined.includes("3") || combined.includes("tercer")) &&
    (combined.includes("bt") || combined.includes("bach") || combined.includes("bgu"))
  ) {
    return "3.º BT";
  }
  return rawCurso.trim() || fallbackHint.trim() || "Curso";
}

function parseTimeRange(raw: string): { start: string; end: string } | null {
  const cleaned = raw
    .replace(/\s+/g, "")
    .replace(/--+/g, "-")
    .replace(/(\d{1,2})\.(\d{2})/g, "$1:$2");

  const match = cleaned.match(/^(\d{1,2}:\d{2})[-–](\d{1,2}:\d{2})$/);
  if (match) {
    const pad = (t: string) => {
      const [h, m] = t.split(":");
      return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
    };
    return { start: pad(match[1]), end: pad(match[2]) };
  }

  const colonMatch = cleaned.match(/^(\d{1,2}:\d{2}):(\d{1,2}:\d{2})$/);
  if (colonMatch) {
    const pad = (t: string) => {
      const [h, m] = t.split(":");
      return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
    };
    return { start: pad(colonMatch[1]), end: pad(colonMatch[2]) };
  }

  return null;
}

function detectWeekdayFromHeader(cellText: string): number | null {
  const norm = normalizeStr(cellText);
  if (norm.includes("lunes")) return 1;
  if (norm.includes("martes")) return 2;
  if (norm.includes("miercoles")) return 3;
  if (norm.includes("jueves")) return 4;
  if (norm.includes("viernes")) return 5;
  return null;
}

function isIgnoredCellText(text: string): boolean {
  const norm = normalizeStr(text);
  if (!norm) return true;
  if (/^[rec\s]+$/i.test(norm) && norm.replace(/\s+/g, "") === "recreo") return true;
  if (norm === "recreo" || norm === "r" || norm === "e" || norm === "c" || norm === "e o") {
    return true;
  }
  if (
    norm.includes("registro de notas") ||
    norm.includes("supervision") ||
    norm.includes("actividades de gestion")
  ) {
    return true;
  }
  return false;
}

function extractLabelValueFromRows(
  rows: string[][],
  keywords: string[]
): string {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] || "").trim();
      const norm = normalizeStr(cell);
      if (keywords.some((kw) => norm.includes(kw))) {
        const colonIdx = cell.indexOf(":");
        if (colonIdx !== -1) {
          const after = cell.slice(colonIdx + 1).trim();
          if (after && !/^(ano de basica|grado|tutor|docente)/i.test(normalizeStr(after))) {
            return after;
          }
        }
        for (let k = c + 1; k < row.length; k++) {
          const next = String(row[k] || "").trim();
          if (next) return next;
        }
      }
    }
  }
  return "";
}

export function parseExcelHorarios(
  buffer: Buffer,
  fileName: string
): ParsedHorarioBlock[] {
  const lowerName = normalizeStr(fileName);
  if (lowerName.startsWith("formato horario")) return [];

  const wb = XLSX.read(buffer, { type: "buffer" });
  const results: ParsedHorarioBlock[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheetNorm = normalizeStr(sheetName);
    if (sheetNorm === "personal completo") continue;

    const ws = wb.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json(ws, {
      header: 1,
      defval: "",
    }) as any[][];
    const rows = rawRows.map((r) =>
      r.map((c) => String(c || "").replace(/\s+/g, " ").trim())
    );

    let headerRowIdx = -1;
    let timeColIdx = -1;
    const dayColMap = new Map<number, number>();

    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const row = rows[r];
      const tempDays = new Map<number, number>();
      let tempTimeCol = -1;

      for (let c = 0; c < row.length; c++) {
        const txt = row[c];
        const norm = normalizeStr(txt);
        if (norm.includes("tiempo") || norm === "hora") {
          tempTimeCol = c;
        }
        const wd = detectWeekdayFromHeader(txt);
        if (wd !== null && !Array.from(tempDays.values()).includes(wd)) {
          tempDays.set(c, wd);
        }
      }

      if (tempDays.size >= 3) {
        headerRowIdx = r;
        timeColIdx = tempTimeCol !== -1 ? tempTimeCol : 1;
        tempDays.forEach((wd, cIdx) => dayColMap.set(cIdx, wd));
        break;
      }
    }

    if (headerRowIdx === -1) continue;

    const rawCurso = extractLabelValueFromRows(rows, ["grado", "curso", "ano de basica"]);
    const rawTutor = extractLabelValueFromRows(rows, ["tutor", "docente"]);
    const hint = `${sheetName} ${fileName}`;
    const cursoNombre = canonicalCourseName(rawCurso, rawCurso ? "" : hint);

    const sheetBlocks: ParsedHorarioBlock[] = [];
    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length === 0) continue;

      let timeVal = row[timeColIdx] || "";
      let timeRange = parseTimeRange(timeVal);
      if (!timeRange) {
        for (let c = 0; c <= Math.min(2, row.length - 1); c++) {
          const cand = parseTimeRange(row[c] || "");
          if (cand) {
            timeRange = cand;
            break;
          }
        }
      }
      if (!timeRange) continue;

      dayColMap.forEach((diaSemana, colIdx) => {
        const subjectRaw = String(row[colIdx] || "").trim();
        if (!subjectRaw || isIgnoredCellText(subjectRaw)) return;
        sheetBlocks.push({
          curso_nombre: cursoNombre,
          tutor_nombre: rawTutor,
          dia_semana: diaSemana,
          hora_inicio: timeRange!.start,
          hora_fin: timeRange!.end,
          asignatura: subjectRaw.toUpperCase(),
        });
      });
    }

    if (sheetBlocks.length > 0) {
      results.push(...sheetBlocks);
    }
  }

  return results;
}

export async function parseDocxHorarios(
  buffer: Buffer,
  fileName: string
): Promise<ParsedHorarioBlock[]> {
  const { value: html } = await mammoth.convertToHtml({ buffer });
  const textRes = await mammoth.extractRawText({ buffer });
  const rawText = textRes.value || "";

  const rawCurso =
    rawText.match(/AÑO\s+DE\s+B[ÁA]SICA\s*:\s*([^\n\r]+)/i)?.[1]?.trim() ||
    rawText.match(/GRADO[^:]*:\s*([^\n\r]+)/i)?.[1]?.trim() ||
    "";
  const rawTutor =
    rawText
      .match(/DOCENTE\s*:\s*([^\n\r\t]+)/i)?.[1]
      ?.replace(/AÑO\s+DE\s+B[ÁA]SICA.*$/i, "")
      .trim() || "";

  const cursoNombre = canonicalCourseName(rawCurso, fileName);

  const rowMatches = Array.from(html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi));
  const tableRows = rowMatches.map((m) =>
    Array.from(m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)).map((c) =>
      c[1]
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    )
  );

  let headerIdx = -1;
  let timeCol = 1;
  const dayColMap = new Map<number, number>();

  for (let r = 0; r < tableRows.length; r++) {
    const row = tableRows[r];
    const tempDays = new Map<number, number>();
    let tempTime = -1;
    for (let c = 0; c < row.length; c++) {
      if (normalizeStr(row[c]).includes("tiempo")) tempTime = c;
      const wd = detectWeekdayFromHeader(row[c]);
      if (wd !== null) tempDays.set(c, wd);
    }
    if (tempDays.size >= 3) {
      headerIdx = r;
      timeCol = tempTime !== -1 ? tempTime : 1;
      tempDays.forEach((wd, cIdx) => dayColMap.set(cIdx, wd));
      break;
    }
  }

  if (headerIdx === -1) return [];

  const blocks: ParsedHorarioBlock[] = [];
  for (let r = headerIdx + 1; r < tableRows.length; r++) {
    const row = tableRows[r];
    let timeRange = parseTimeRange(row[timeCol] || "");
    if (!timeRange) {
      for (let c = 0; c <= Math.min(2, row.length - 1); c++) {
        const cand = parseTimeRange(row[c] || "");
        if (cand) {
          timeRange = cand;
          break;
        }
      }
    }
    if (!timeRange) continue;

    dayColMap.forEach((diaSemana, colIdx) => {
      const subjectRaw = String(row[colIdx] || "").trim();
      if (!subjectRaw || isIgnoredCellText(subjectRaw)) return;
      blocks.push({
        curso_nombre: cursoNombre,
        tutor_nombre: rawTutor,
        dia_semana: diaSemana,
        hora_inicio: timeRange!.start,
        hora_fin: timeRange!.end,
        asignatura: subjectRaw.toUpperCase(),
      });
    });
  }

  return blocks;
}
