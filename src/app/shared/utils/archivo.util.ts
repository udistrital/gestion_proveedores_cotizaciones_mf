/** Utilidades mínimas para manejar archivos en el navegador. */

/** Decodifica un base64 (con o sin prefijo `data:`) en bytes. */
export function base64ABytes(base64: string): Uint8Array<ArrayBuffer> {
  const limpio = base64
    .replace(/^data:(.*,)?/, "")
    .replace(/\s/g, "");
  const binario = window.atob(limpio);
  const buffer = new ArrayBuffer(binario.length);
  const bytes = new Uint8Array(buffer);

  for (let i = 0; i < binario.length; i += 1) {
    bytes[i] = binario.charCodeAt(i);
  }

  return bytes;
}

/** Convierte un base64 en un Blob descargable. */
export function base64ABlob(
  base64: string,
  tipo: string = "application/pdf",
): Blob {
  return new Blob([base64ABytes(base64)], { type: tipo });
}

/** Dispara la descarga de un Blob con un nombre seguro. */
export function descargarBlob(blob: Blob, nombre: string): void {
  const base = (nombre || "documento")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-");
  const archivo = /\.pdf$/i.test(base) ? base : `${base}.pdf`;
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");

  enlace.href = url;
  enlace.download = archivo;
  enlace.click();

  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
