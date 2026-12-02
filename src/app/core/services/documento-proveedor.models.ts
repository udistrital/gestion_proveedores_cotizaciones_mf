/** Respuesta de Nuxeo al subir un archivo. */
export interface ArchivoNuxeo {
  Id: number;
  Enlace: string;
  [clave: string]: unknown;
}

/** Documento tal como lo devuelve `gestion_proveedores_crud`. */
export interface DocumentoProveedorCrud {
  Id: number;
  TipoDocumentoId: number;
  TipoSoporte: string;
  NuxeoId?: number | null;
  Enlace: string;
  Nombre?: string | null;
  Descripcion?: string | null;
  Tamano?: number | null;
  ProveedorId: number | { Id: number };
  Activo: boolean;
  FechaCreacion: string;
  UsuarioCreacionId?: number | null;
  FechaModificacion?: string | null;
  UsuarioModificacionId?: number | null;
}

/** Datos necesarios para crear o actualizar una referencia documental. */
export interface ReferenciaDocumentoInput {
  proveedorId: number;
  tipoDocumentoId: number;
  tipoSoporte: string;
  enlace: string;
  nuxeoId?: number;
  nombre?: string;
  descripcion?: string;
  tamano?: number;
  usuarioCreacionId?: number | null;
  usuarioModificacionId?: number | null;
}

/** Resultado normalizado al guardar una referencia. */
export interface ReferenciaGuardada {
  id: string | number;
  enlace: string;
}

/** Resultado de persistir un lote de documentos. */
export interface ResultadoPersistenciaDocumentos {
  total: number;
  guardados: number;
  errores: string[];
  /** Ids asignados por el backend, indexados por el control del formulario. */
  idsPorControl: Record<string, string | number>;
}

/** Contexto necesario para asociar los soportes con el proveedor. */
export interface ContextoDocumentosRegistro {
  /** Clave de negocio usada para descartar el estado si cambia la entidad. */
  claveRegistro: string;
  tipoRegistro: "P_NATURAL" | "P_JURIDICA";
  /** Id del proveedor; solo está disponible después del registro en el MID. */
  proveedorId?: number;
  tipoDocumentoIdentificacion?: string;
  numeroDocumentoIdentificacion?: string;
}
