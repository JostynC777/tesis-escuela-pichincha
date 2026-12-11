export function translateSupabaseError(
  err: unknown,
  fallback = "Ocurrió un error al procesar la solicitud. Intenta nuevamente."
): string {
  const raw =
    typeof err === "string"
      ? err
      : (err as any)?.message || (err as any)?.error_description || "";
  const msg = String(raw).trim();
  const code = String((err as any)?.code || "").trim();
  const lower = msg.toLowerCase();

  if (!msg) return fallback;

  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("fetch failed") ||
    lower.includes("network request failed")
  ) {
    return "Error de conexión con el servidor. Verifica tu conexión a internet e intenta nuevamente.";
  }

  if (
    lower.includes("invalid login credentials") ||
    lower.includes("invalid_credentials")
  ) {
    return "Correo, cédula o contraseña incorrectos. Verifica tus datos e intenta nuevamente.";
  }

  if (
    lower.includes("user not found") ||
    code === "user_not_found" ||
    code === "auth/user-not-found"
  ) {
    return "No existe una cuenta registrada con esas credenciales.";
  }

  if (lower.includes("email not confirmed")) {
    return "Tu cuenta aún no ha sido confirmada. Contacta a Dirección.";
  }

  if (
    lower.includes("jwt expired") ||
    lower.includes("invalid jwt") ||
    lower.includes("session_not_found") ||
    lower.includes("refresh_token_not_found")
  ) {
    return "Tu sesión ha expirado. Inicia sesión nuevamente.";
  }

  if (code === "23505" || lower.includes("duplicate key")) {
    return "Ya existe un registro con ese identificador o dato único en el sistema.";
  }

  if (code === "23514" || lower.includes("violates check constraint")) {
    return "Uno de los valores ingresados está fuera del rango permitido.";
  }

  if (code === "23502" || lower.includes("violates not-null constraint")) {
    return "Faltan campos obligatorios por completar antes de guardar.";
  }

  if (code === "23503" || lower.includes("violates foreign key constraint")) {
    return "La referencia seleccionada no es válida o ya no se encuentra disponible.";
  }

  if (
    code === "42501" ||
    lower.includes("row-level security") ||
    lower.includes("permission denied")
  ) {
    return "No tienes permisos suficientes para realizar esta acción.";
  }

  if (lower.includes("password should be at least")) {
    return "La contraseña debe tener al menos 6 caracteres.";
  }

  if (lower.includes("new password should be different")) {
    return "La nueva contraseña debe ser diferente a la actual.";
  }

  if (
    lower.includes("payload too large") ||
    lower.includes("exceeded the maximum allowed size")
  ) {
    return "El archivo supera el tamaño máximo permitido.";
  }

  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Demasiados intentos seguidos. Espera unos segundos e intenta nuevamente.";
  }

  return msg;
}
