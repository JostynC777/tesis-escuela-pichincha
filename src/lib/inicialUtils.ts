export const DEFAULT_INICIAL_AMBITOS = [
  "Identidad y Autonomía",
  "Convivencia",
  "Expresión Corporal",
  "Descubrimiento del Medio Natural y Cultural",
  "Expresión Artística",
  "Relaciones Lógico Matemáticas",
  "Comprensión y Expresión Oral y Escrita",
] as const;

export const MINEDUC_CUALITATIVA_SCALE = [
  "A+",
  "A-",
  "B+",
  "B-",
  "C+",
  "C-",
  "D+",
  "D-",
  "E+",
  "E-",
] as const;

export type CotejoValor = "A" | "EP" | "I";

export const COTEJO_TO_MINEDUC: Record<CotejoValor, string> = {
  A: "A-",
  EP: "B+",
  I: "C+",
};

export function isInicialOrPreparatoriaCourse(courseName?: string | null): boolean {
  const norm = String(courseName || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!norm) return false;
  if (norm.includes("inicial 1") || norm.includes("inicial i")) return true;
  if (norm.includes("inicial 2") || norm.includes("inicial ii")) return true;
  if (norm.includes("preparatoria")) return true;
  if (
    /\b(1|1ro|1ero|primero)\b/.test(norm) &&
    (norm.includes("egb") || norm.includes("basica")) &&
    !norm.includes("10")
  ) {
    return true;
  }
  return false;
}

export function sanitizeExcelSheetName(name: string, used: Set<string>): string {
  const cleaned = String(name || "Ambito")
    .replace(/[\\/*?:[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 28);
  let candidate = cleaned || "Ambito";
  let idx = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${idx})`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    idx++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}
