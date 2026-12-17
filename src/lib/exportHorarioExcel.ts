import ExcelJS from "exceljs";

export interface HorarioBloqueExcel {
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
  asignatura: string;
}

export interface ExportHorarioExcelParams {
  cursoNombre: string;
  docenteNombre: string;
  bloques: HorarioBloqueExcel[];
  institucion?: string;
}

function getSubjectFillArgb(asignatura: string): string {
  const norm = String(asignatura || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();

  if (norm.includes("INGLES")) return "FF5B9BD5";
  if (norm.includes("EDUCACION FISICA")) return "FFFFFF00";
  if (norm.includes("EDUCACION ARTISTICA") || norm.includes("ECA")) {
    return "FFFCE4D6";
  }
  return "FFFFFFFF";
}

const THIN_BLACK_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF000000" } },
  left: { style: "thin", color: { argb: "FF000000" } },
  bottom: { style: "thin", color: { argb: "FF000000" } },
  right: { style: "thin", color: { argb: "FF000000" } },
};

const GREEN_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF92D050" },
};

export async function exportarHorarioCursoExcel({
  cursoNombre,
  docenteNombre,
  bloques,
}: ExportHorarioExcelParams): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Horario", {
    pageSetup: {
      orientation: "landscape",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
    },
  });

  ws.columns = [
    { width: 8 },
    { width: 16 },
    { width: 24 },
    { width: 24 },
    { width: 24 },
    { width: 24 },
    { width: 24 },
  ];

  const row1 = ws.getRow(1);
  row1.getCell(1).value = `GRADO: ${cursoNombre}`;
  row1.getCell(1).font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF000000" } };
  row1.getCell(1).alignment = { horizontal: "left", vertical: "middle" };

  const row2 = ws.getRow(2);
  row2.getCell(1).value = `DOCENTE: ${docenteNombre}`;
  row2.getCell(1).font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF000000" } };
  row2.getCell(1).alignment = { horizontal: "left", vertical: "middle" };

  ws.getRow(3).height = 12;

  const headers = ["HORAS", "TIEMPO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES"];
  const headerRow = ws.getRow(4);
  headerRow.height = 34;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.fill = GREEN_FILL;
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF000000" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = THIN_BLACK_BORDER;
  });

  const slotMap = new Map<
    string,
    { hora_inicio: string; hora_fin: string; days: Record<number, string> }
  >();
  for (const b of bloques) {
    const hi = String(b.hora_inicio || "").slice(0, 5);
    const hf = String(b.hora_fin || "").slice(0, 5);
    if (!hi || !hf) continue;
    const key = `${hi}__${hf}`;
    if (!slotMap.has(key)) {
      slotMap.set(key, { hora_inicio: hi, hora_fin: hf, days: {} });
    }
    slotMap.get(key)!.days[b.dia_semana] = String(b.asignatura || "").trim();
  }

  const sortedSlots = Array.from(slotMap.values()).sort((a, b) =>
    a.hora_inicio.localeCompare(b.hora_inicio)
  );

  const tableRows: Array<
    | { type: "recreo"; tiempo: string }
    | { type: "class"; horaNum: number; tiempo: string; days: Record<number, string> }
  > = [];

  let recreoInserted = false;
  let horaNum = 1;
  for (const slot of sortedSlots) {
    if (!recreoInserted && slot.hora_inicio >= "09:50") {
      tableRows.push({ type: "recreo", tiempo: "09:35 - 10:05" });
      recreoInserted = true;
    }
    tableRows.push({
      type: "class",
      horaNum: horaNum++,
      tiempo: `${slot.hora_inicio} - ${slot.hora_fin}`,
      days: slot.days,
    });
  }
  if (!recreoInserted && tableRows.length > 0) {
    tableRows.push({ type: "recreo", tiempo: "09:35 - 10:05" });
  }

  let currentRowIdx = 5;
  const recreoLetters = ["R", "E", "C", "R", "E   O"];

  for (const item of tableRows) {
    const row = ws.getRow(currentRowIdx);
    if (item.type === "recreo") {
      row.height = 28;
      row.getCell(1).value = "";
      row.getCell(2).value = item.tiempo;
      for (let c = 1; c <= 7; c++) {
        const cell = row.getCell(c);
        if (c >= 3) {
          cell.value = recreoLetters[c - 3];
        }
        cell.fill = GREEN_FILL;
        cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF000000" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = THIN_BLACK_BORDER;
      }
    } else {
      row.height = 36;
      const cHora = row.getCell(1);
      cHora.value = item.horaNum;
      cHora.fill = GREEN_FILL;
      cHora.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF000000" } };
      cHora.alignment = { horizontal: "center", vertical: "middle" };
      cHora.border = THIN_BLACK_BORDER;

      const cTiempo = row.getCell(2);
      cTiempo.value = item.tiempo;
      cTiempo.fill = GREEN_FILL;
      cTiempo.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
      cTiempo.alignment = { horizontal: "center", vertical: "middle" };
      cTiempo.border = THIN_BLACK_BORDER;

      for (let day = 1; day <= 5; day++) {
        const subj = (item.days[day] || "").toUpperCase();
        const cell = row.getCell(day + 2);
        cell.value = subj;
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: getSubjectFillArgb(subj) },
        };
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        cell.border = THIN_BLACK_BORDER;
      }
    }
    currentRowIdx++;
  }

  const sigStart = currentRowIdx + 2;

  ws.mergeCells(`F${sigStart}:G${sigStart}`);
  const elabHeader = ws.getCell(`F${sigStart}`);
  elabHeader.value = "ELABORADO POR:";
  elabHeader.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
  elabHeader.alignment = { horizontal: "center", vertical: "middle" };

  const lineRowIdx = sigStart + 3;
  ws.mergeCells(`A${lineRowIdx}:C${lineRowIdx}`);
  const leftLine = ws.getCell(`A${lineRowIdx}`);
  leftLine.value = "..........................................";
  leftLine.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
  leftLine.alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells(`A${lineRowIdx + 1}:C${lineRowIdx + 1}`);
  const leftRole = ws.getCell(`A${lineRowIdx + 1}`);
  leftRole.value = "DIRECTORA";
  leftRole.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
  leftRole.alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells(`F${lineRowIdx}:G${lineRowIdx}`);
  const rightLine = ws.getCell(`F${lineRowIdx}`);
  rightLine.value = "..........................................";
  rightLine.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
  rightLine.alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells(`F${lineRowIdx + 1}:G${lineRowIdx + 1}`);
  const rightName = ws.getCell(`F${lineRowIdx + 1}`);
  rightName.value = docenteNombre.toUpperCase();
  rightName.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
  rightName.alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells(`F${lineRowIdx + 2}:G${lineRowIdx + 2}`);
  const rightRole = ws.getCell(`F${lineRowIdx + 2}`);
  rightRole.value = "DOCENTE";
  rightRole.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
  rightRole.alignment = { horizontal: "center", vertical: "middle" };

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Horario_${cursoNombre.replace(/\s+/g, "_")}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
