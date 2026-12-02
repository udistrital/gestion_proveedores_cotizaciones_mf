/**
 * Soportes documentales del registro de proveedores.
 *
 * Los valores son estables y se comparten con el CRUD de proveedores; no
 * provienen de parametros_crud.
 */
export const SOPORTE_POR_CONTROL = {
  rutArchivo: "RUT",
  certificadoRup: "RUP",
  declaracionRentaArchivo: "DECLARACION_RENTA",
} as const;

export type ControlDocumentoProveedor = keyof typeof SOPORTE_POR_CONTROL;
export type TipoSoporteDocumento =
  (typeof SOPORTE_POR_CONTROL)[ControlDocumentoProveedor];

export const CONTROL_POR_SOPORTE: Record<
  TipoSoporteDocumento,
  ControlDocumentoProveedor
> = {
  RUT: "rutArchivo",
  RUP: "certificadoRup",
  DECLARACION_RENTA: "declaracionRentaArchivo",
};
