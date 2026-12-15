import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { cargarPlantilla } from "@/lib/excelTemplateLoader";

const MONTH_SHEETS = [
  "ENERO",
  "FEBRERO",
  "MARZO",
  "ABRIL",
  "MAYO",
  "JUNIO",
  "JULIO",
  "AGOSTO",
  "SEPTIEMBRE",
  "OCTUBRE",
  "NOVIEMBRE",
  "DICIEMBRE",
];

const WEEKDAY_LETTERS = ["D", "L", "M", "M", "J", "V", "S"];

function statusToSigla(estado?: string | null): "P" | "A" | "F" | "FI" | "FJ" | "" {
  const norm = String(estado || "").trim().toUpperCase();
  if (norm === "PRESENTE" || norm === "ASISTENCIA" || norm === "P") return "P";
  if (norm === "ATRASO" || norm === "A") return "A";
  if (norm === "FALTA_INJUSTIFICADA" || norm === "FI") return "FI";
  if (norm === "FALTA_JUSTIFICADA" || norm === "JUSTIFICADO" || norm === "FJ") return "FJ";
  if (norm === "FALTA" || norm === "AUSENTE" || norm === "F") return "F";
  return "";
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
    const asignaturaNombre = String(body?.asignaturaNombre || "Todas las Asignaturas");
    const docenteNombre = String(body?.docenteNombre || "Docente");
    const year = Number(body?.year || new Date().getFullYear());
    const month = Number(body?.month ?? new Date().getMonth());
    const students: { id: string; nombre: string }[] = Array.isArray(body?.students)
      ? body.students
      : [];
    const records: { estudiante_id: string; fecha: string; estado: string }[] =
      Array.isArray(body?.records) ? body.records : [];

    const wb = await cargarPlantilla(
      "46. FORMATO ASISTENCIA ACTUALIZADA 26-27.xlsx",
      req.nextUrl.origin,
      "FORMATO ASISTENCIA"
    );
    const monthName = MONTH_SHEETS[month] || "DICIEMBRE";
    const sheetName = wb.Sheets[monthName] ? monthName : wb.SheetNames[0];
    const sheetIndex = Math.max(0, wb.SheetNames.indexOf(sheetName));
    wb.Workbook = {
      ...(wb.Workbook || {}),
      Views: [{ activeTab: sheetIndex } as any],
    };

    const ws = wb.Sheets[sheetName];

    for (const sName of wb.SheetNames) {
      const sheetObj = wb.Sheets[sName];
      if (!sheetObj) continue;
      for (const addr of Object.keys(sheetObj)) {
        if (addr.startsWith("!")) continue;
        const cell = sheetObj[addr];
        if (cell && cell.t === "s" && typeof cell.v === "string" && cell.v.includes("\r")) {
          cell.v = cell.v.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
          if (cell.w) {
            cell.w = cell.w.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
          }
        }
      }
    }

    setCellValue(ws, "A9", "DOCENTE:");
    setCellValue(ws, "C9", docenteNombre);
    setCellValue(ws, "F9", "AÑO DE BÁSICA/BACHILLERATO:");
    setCellValue(ws, "L9", cursoNombre);
    setCellValue(ws, "P9", "ASIGNATURA:");
    setCellValue(ws, "S9", asignaturaNombre);
    setCellValue(ws, "C11", `${monthName} ${year}`);

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const workdays: { day: number; iso: string; letter: string }[] = [];
    const monthStr = String(month + 1).padStart(2, "0");

    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, month, d);
      const dow = dt.getDay();
      if (dow >= 1 && dow <= 5) {
        workdays.push({
          day: d,
          iso: `${year}-${monthStr}-${String(d).padStart(2, "0")}`,
          letter: WEEKDAY_LETTERS[dow],
        });
      }
    }

    setCellValue(ws, "F11", `DIAS LABORADOS: ${workdays.length}`);

    const dayColStart = 5;
    const maxDayCols = 23;
    for (let i = 0; i < maxDayCols; i++) {
      const colName = XLSX.utils.encode_col(dayColStart + i);
      if (i < workdays.length) {
        setCellValue(ws, `${colName}13`, workdays[i].letter);
        setCellValue(ws, `${colName}14`, workdays[i].day);
      } else {
        delete ws[`${colName}13`];
        delete ws[`${colName}14`];
      }
    }

    setCellValue(ws, "AH13", "P");

    const recordMap = new Map<string, string>();
    for (const rec of records) {
      const key = `${rec.estudiante_id}__${String(rec.fecha || "").slice(0, 10)}`;
      recordMap.set(key, statusToSigla(rec.estado));
    }

    const startRow = 15;
    const maxClearRow = Math.max(38, startRow + students.length + 2);

    for (let r = startRow; r <= maxClearRow; r++) {
      const idx = r - startRow;
      if (idx < students.length) {
        const st = students[idx];
        setCellValue(ws, `A${r}`, idx + 1);
        setCellValue(ws, `B${r}`, st.nombre);

        let countP = 0;
        let countA = 0;
        let countF = 0;
        let countFI = 0;
        let countFJ = 0;

        for (let i = 0; i < maxDayCols; i++) {
          const colName = XLSX.utils.encode_col(dayColStart + i);
          if (i < workdays.length) {
            const sigla = recordMap.get(`${st.id}__${workdays[i].iso}`) || "";
            if (sigla) {
              setCellValue(ws, `${colName}${r}`, sigla);
              if (sigla === "P") countP += 1;
              else if (sigla === "A") countA += 1;
              else if (sigla === "F") countF += 1;
              else if (sigla === "FI") countFI += 1;
              else if (sigla === "FJ") countFJ += 1;
            } else {
              delete ws[`${colName}${r}`];
            }
          } else {
            delete ws[`${colName}${r}`];
          }
        }

        setCellValue(ws, `AD${r}`, countFJ);
        setCellValue(ws, `AE${r}`, countFI);
        setCellValue(ws, `AF${r}`, countA);
        setCellValue(ws, `AG${r}`, countFJ + countFI + countF);
        setCellValue(ws, `AH${r}`, countP);
      } else {
        delete ws[`A${r}`];
        delete ws[`B${r}`];
        for (let i = 0; i < maxDayCols; i++) {
          delete ws[`${XLSX.utils.encode_col(dayColStart + i)}${r}`];
        }
        for (const c of ["AD", "AE", "AF", "AG", "AH"]) {
          delete ws[`${c}${r}`];
        }
      }
    }

    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    const safeCurso = cursoNombre.replace(/[^a-zA-Z0-9_-]+/g, "_");
    const filename = `Asistencia_${monthName}_${year}_${safeCurso}.xlsx`;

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
      { error: err?.message || "No se pudo generar el reporte mensual." },
      { status: 500 }
    );
  }
}
