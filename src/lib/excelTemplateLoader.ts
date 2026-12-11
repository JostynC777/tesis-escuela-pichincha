import fs from "fs";
import path from "path";
import * as XLSX from "xlsx";

export async function cargarPlantilla(
  nombreArchivo: string,
  origin: string,
  fallbackKeyword?: string
): Promise<XLSX.WorkBook> {
  const baseDir = path.join(process.cwd(), "public", "formatos_institucionales");

  try {
    if (fs.existsSync(baseDir)) {
      const exactPath = path.join(baseDir, nombreArchivo);
      if (fs.existsSync(exactPath)) {
        const fileBuf = fs.readFileSync(exactPath);
        return XLSX.read(fileBuf, { type: "buffer", cellStyles: true });
      }
      const files = fs.readdirSync(baseDir);
      const targetUpper = nombreArchivo.toUpperCase();
      const matched =
        files.find((f) => f.toUpperCase() === targetUpper) ||
        (fallbackKeyword
          ? files.find(
              (f) =>
                f.toUpperCase().includes(fallbackKeyword.toUpperCase()) &&
                f.endsWith(".xlsx")
            )
          : undefined);
      if (matched) {
        const fileBuf = fs.readFileSync(path.join(baseDir, matched));
        return XLSX.read(fileBuf, { type: "buffer", cellStyles: true });
      }
    }
  } catch {
  }

  const remoteUrl = `${origin}/formatos_institucionales/${encodeURIComponent(nombreArchivo)}`;
  const res = await fetch(remoteUrl);
  if (!res.ok) {
    throw new Error(`No se pudo cargar la plantilla ${nombreArchivo} (${res.status}).`);
  }
  const arrayBuffer = await res.arrayBuffer();
  return XLSX.read(Buffer.from(arrayBuffer), {
    type: "buffer",
    cellStyles: true,
  });
}
