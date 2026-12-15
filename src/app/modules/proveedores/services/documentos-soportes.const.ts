import { environment } from "src/environments/environment";
import { ContextoDocumentosRegistro } from "src/app/core/services/documento-proveedor.models";
import { TiposDocumentoProveedor } from "./tipo-documento-proveedor.service";

/**
 * Tipos de documento de soporte del registro de proveedores.
 *
 * Los ids reales se resuelven por código contra parametros_crud
 * (`TIP_DOC_PROV`). Los valores de environment son solo respaldo.
 *
 * No confundir con `environment.TIPO_DOCUMENTO.PROVEEDORES` (207), que es el
 * tipo del gestor documental/documentos_crud y solo define la ruta Nuxeo.
 */
export const TIPO_DOCUMENTO_PROVEEDOR_DEFECTO: TiposDocumentoProveedor = {
  rut: environment.TIPO_DOCUMENTO_PROVEEDOR.RUT,
  rup: environment.TIPO_DOCUMENTO_PROVEEDOR.RUP,
  declaracionRenta: environment.TIPO_DOCUMENTO_PROVEEDOR.DECLARACION_RENTA,
};

export type ControlDocumentoProveedor =
  | "rutArchivo"
  | "certificadoRup"
  | "rupArchivo"
  | "declaracionRentaArchivo";

/** Devuelve el id de parametros_crud asociado a un control del formulario. */
export function tipoDocumentoDeControl(
  control: string,
  tipos: TiposDocumentoProveedor,
): number | null {
  switch (control) {
    case "rutArchivo":
      return tipos.rut;
    case "certificadoRup":
    case "rupArchivo":
      return tipos.rup;
    case "declaracionRentaArchivo":
      return tipos.declaracionRenta;
    default:
      return null;
  }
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
  tipos: TiposDocumentoProveedor,
): ControlDocumentoProveedor | null {
  if (tipoDocumentoId === tipos.rut) {
    return "rutArchivo";
  }
  if (tipoDocumentoId === tipos.declaracionRenta) {
    return "declaracionRentaArchivo";
  }
  if (tipoDocumentoId === tipos.rup) {
    return tipoRegistro === "P_JURIDICA" ? "rupArchivo" : "certificadoRup";
  }
  return null;
}
