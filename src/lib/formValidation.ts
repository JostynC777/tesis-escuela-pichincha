export interface ParsedGradeResult {
  valid: boolean;
  value: number | null;
  empty: boolean;
  error: string | null;
}

export function normalizeGradeInput(raw: string): string {
  const replaced = raw.replace(/,/g, ".");
  let cleaned = "";
  let hasDot = false;

  for (const ch of replaced) {
    if (ch >= "0" && ch <= "9") {
      cleaned += ch;
    } else if (ch === "." && !hasDot) {
      cleaned += ".";
      hasDot = true;
    }
  }

  const dotIdx = cleaned.indexOf(".");
  if (dotIdx !== -1) {
    const intPart = cleaned.slice(0, dotIdx);
    const decPart = cleaned.slice(dotIdx + 1, dotIdx + 3);
    cleaned = `${intPart}.${decPart}`;
  }

  return cleaned;
}

export function parseValidatedGrade(raw: string): ParsedGradeResult {
  const trimmed = raw.trim().replace(/,/g, ".");
  if (trimmed === "") {
    return { valid: true, value: null, empty: true, error: null };
  }

  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return {
      valid: false,
      value: null,
      empty: false,
      error: "La nota debe ser un número entre 0.00 y 10.00",
    };
  }

  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 10) {
    return {
      valid: false,
      value: null,
      empty: false,
      error: "La nota debe ser un número entre 0.00 y 10.00",
    };
  }

  return {
    valid: true,
    value: Number(num.toFixed(2)),
    empty: false,
    error: null,
  };
}

export function safeFiniteNumber(val: unknown, fallback = 0): number {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

export function calculateSafeWeightedAverage(
  formativa: number | null,
  proyecto: number | null,
  sumativa: number | null
): number | null {
  if (formativa === null && proyecto === null && sumativa === null) {
    return null;
  }
  const f = formativa !== null && Number.isFinite(formativa) ? Math.min(10, Math.max(0, formativa)) : 0;
  const p = proyecto !== null && Number.isFinite(proyecto) ? Math.min(10, Math.max(0, proyecto)) : 0;
  const s = sumativa !== null && Number.isFinite(sumativa) ? Math.min(10, Math.max(0, sumativa)) : 0;
  const result = Number((f * 0.7 + p * 0.1 + s * 0.2).toFixed(2));
  return Number.isFinite(result) ? result : 0;
}

export function sanitizeDigitsOnly(raw: string, maxLength = 10): string {
  return raw.replace(/\D/g, "").slice(0, maxLength);
}

export function isValidEmailFormat(raw: string): boolean {
  const clean = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function isValidCedulaDigits(raw: string): boolean {
  const clean = raw.trim();
  return /^\d{9,10}$/.test(clean);
}

export function validateUploadFile(
  file: File,
  allowedExtensions: string[],
  maxSizeMB: number
): string | null {
  const lower = file.name.toLowerCase();
  const hasValidExt = allowedExtensions.some((ext) =>
    lower.endsWith(ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`)
  );

  if (!hasValidExt) {
    return `Formato no permitido. Solo se aceptan archivos: ${allowedExtensions.join(", ")}.`;
  }

  if (file.size <= 0) {
    return "El archivo seleccionado está vacío.";
  }

  if (file.size > maxSizeMB * 1024 * 1024) {
    return `El archivo supera el peso máximo permitido de ${maxSizeMB} MB.`;
  }

  return null;
}
