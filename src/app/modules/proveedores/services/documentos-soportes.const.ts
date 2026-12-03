import { environment } from "src/environments/environment";
import { ContextoDocumentosRegistro } from "src/app/core/services/documento-proveedor.models";

/**
 * Tipos de documento de soporte del registro de proveedores.
 *
 * Los IDs provienen de `parametros_crud` de intranet, catálogo
 * `Gestión de Proveedores / TIP_DOC_PROV`, y son los que se guardan en
 * `proveedores.documento.tipo_documento_id`.
 *
 * No confundir con `environment.TIPO_DOCUMENTO.PROVEEDORES` (207), que es el
 * tipo del gestor documental/documentos_crud y solo define la ruta Nuxeo.
 */
export const TIPO_DOCUMENTO_POR_CONTROL = {
  rutArchivo: environment.TIPO_DOCUMENTO_PROVEEDOR.RUT,
  certificadoRup: environment.TIPO_DOCUMENTO_PROVEEDOR.RUP,
  rupArchivo: environment.TIPO_DOCUMENTO_PROVEEDOR.RUP,
  declaracionRentaArchivo:
    environment.TIPO_DOCUMENTO_PROVEEDOR.DECLARACION_RENTA,
} as const;

export type ControlDocumentoProveedor =
  keyof typeof TIPO_DOCUMENTO_POR_CONTROL;

/** Devuelve el id de parametros_crud asociado a un control del formulario. */
export function tipoDocumentoDeControl(control: string): number | null {
  return (
    TIPO_DOCUMENTO_POR_CONTROL[control as ControlDocumentoProveedor] ?? null
  );
}

/**
 * Devuelve el control del formulario asociado a un `TipoDocumentoId` de
 * `proveedores.documento`.
 *
 * RUP comparte el mismo id en persona natural (`certificadoRup`) y jurídica
 * (`rupArchivo`), por eso el control se elige según el tipo de registro.
 */
export function controlDeTipoDocumento(
  tipoDocumentoId: number,
  tipoRegistro: ContextoDocumentosRegistro["tipoRegistro"],
): ControlDocumentoProveedor | null {
  if (tipoDocumentoId === environment.TIPO_DOCUMENTO_PROVEEDOR.RUT) {
    return "rutArchivo";
  }
  if (
    tipoDocumentoId === environment.TIPO_DOCUMENTO_PROVEEDOR.DECLARACION_RENTA
  ) {
    return "declaracionRentaArchivo";
  }
  if (tipoDocumentoId === environment.TIPO_DOCUMENTO_PROVEEDOR.RUP) {
    return tipoRegistro === "P_JURIDICA" ? "rupArchivo" : "certificadoRup";
  }
  return null;
}
