import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import * as XLSX from "xlsx";

interface GradeExportRow {
  studentName: string;
  formativa: number;
  proyecto: number;
  sumativa: number;
  promedio: number;
  comportamiento?: string;
}

function getCualitativoRLOEI(promedio: number): string {
  if (promedio >= 9.0) return "DA";
  if (promedio >= 7.0) return "AA";
  if (promedio > 4.0) return "PA";
  return "NA";
}

function selectGradesTemplateFile(nivel?: string): string {
  const norm = String(nivel || "").toLowerCase();
  if (norm.includes("elemental") || norm.includes("preparatoria") || norm.includes("inicial")) {
    return "34. FORMATO NOTAS BASICA ELEMENTAL 26-27.xlsx";
  }
  if (norm.includes("superior") || norm.includes("bachillerato")) {
    return "34. FORMATO NOTAS BASICA SUPERIOR-BACHILLERATO 26-27.xlsx";
  }
  return "34. FORMATO NOTAS BASICA MEDIA 26-27.xlsx";
}

function resolveGradesTemplatePath(nivel?: string): string {
  const baseDir = path.join(process.cwd(), "public", "formatos_institucionales");
  const preferred = selectGradesTemplateFile(nivel);
  const preferredPath = path.join(baseDir, preferred);
  if (fs.existsSync(preferredPath)) {
    return preferredPath;
  }
  const files = fs.readdirSync(baseDir);
  const fallback =
    files.find((f) => f.toUpperCase().includes("FORMATO NOTAS") && f.endsWith(".xlsx")) ||
    "34. FORMATO NOTAS BASICA ELEMENTAL 26-27.xlsx";
  return path.join(baseDir, fallback);
}

function setCellValue(
  ws: XLSX.WorkSheet,
  ref: string,
  value: string | number
) {
  const existing = ws[ref];
  const isNum = typeof value === "number";
  ws[ref] = {
    ...(existing || {}),
    t: isNum ? "n" : "s",
    v: value,
    f: undefined,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const cursoNombre = String(body?.cursoNombre || "Curso");
    const nivel = String(body?.nivel || "");
    const asignaturaNombre = String(body?.asignaturaNombre || "Asignatura");
    const docenteNombre = String(body?.docenteNombre || "Docente");
    const trimestre = Number(body?.trimestre || 1);
    const rows: GradeExportRow[] = Array.isArray(body?.rows) ? body.rows : [];

    const templatePath = resolveGradesTemplatePath(nivel);

    const wb = XLSX.readFile(templatePath, { cellStyles: true });
    const sheetMap: Record<number, string> = {
      1: "1er TRIMESTRE",
      2: "2do TRIMESTRE",
      3: "3er TRIMESTRE",
    };
    const targetSheetName =
      sheetMap[trimestre] && wb.Sheets[sheetMap[trimestre]]
        ? sheetMap[trimestre]
        : wb.SheetNames[0];

    const ws = wb.Sheets[targetSheetName];

    setCellValue(ws, "A5", `CURSO: ${cursoNombre}`);
    setCellValue(ws, "D5", `ASIGNATURA: ${asignaturaNombre}`);
    setCellValue(ws, "N5", `DOCENTE: ${docenteNombre}`);
    setCellValue(ws, "A8", rows.length);

    const startRow = 10;
    const maxClearRow = Math.max(50, startRow + rows.length + 5);

    for (let r = startRow; r <= maxClearRow; r++) {
      const idx = r - startRow;
      if (idx < rows.length) {
        const item = rows[idx];
        const f = Number(item.formativa || 0);
        const p = Number(item.proyecto || 0);
        const s = Number(item.sumativa || 0);
        const prom = Number(item.promedio || 0);

        setCellValue(ws, `A${r}`, idx + 1);
        setCellValue(ws, `B${r}`, item.studentName);
        setCellValue(ws, `C${r}`, Number(f.toFixed(2)));
        setCellValue(ws, `K${r}`, Number(f.toFixed(2)));
        setCellValue(ws, `L${r}`, Number((f * 0.7).toFixed(2)));
        setCellValue(ws, `M${r}`, Number(p.toFixed(2)));
        setCellValue(ws, `N${r}`, Number((p * 0.1).toFixed(2)));
        setCellValue(ws, `O${r}`, Number(s.toFixed(2)));
        setCellValue(ws, `Q${r}`, Number((s * 0.2).toFixed(2)));
        setCellValue(ws, `R${r}`, Number(prom.toFixed(2)));
        setCellValue(ws, `S${r}`, getCualitativoRLOEI(prom));
        if (item.comportamiento) {
          setCellValue(ws, `T${r}`, item.comportamiento);
        } else {
          delete ws[`T${r}`];
        }
      } else {
        for (const col of ["A", "B", "C", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T"]) {
          delete ws[`${col}${r}`];
        }
      }
    }

    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    const safeCurso = cursoNombre.replace(/[^a-zA-Z0-9_-]+/g, "_");
    const filename = `Notas_T${trimestre}_${safeCurso}.xlsx`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "No se pudo generar el archivo de notas." },
      { status: 500 }
    );
  }
}
