export interface DatosIdentificacionMid {
  Numero: string;
  TipoDocumentoId?: number;
  DigitoVerficacion?: number;
  CiudadExpedicion?: number;
  FechaExpedicion?: string;
}

export interface TerceroMid {
  NombreCompleto?: string;
  PrimerNombre?: string;
  SegundoNombre?: string;
  PrimerApellido?: string;
  SegundoApellido?: string;
  FechaNacimiento?: string;
  TipoContribuyenteId?: number;
  UsuarioWso2?: string;
  DatosIdentificacion?: DatosIdentificacionMid[];
}

export interface ContactoMid {
  Id?: number;
  NombreContacto?: string;
  ValorEspecifico?: string;
  TipoCanalContactoId?: number;
  Proposito?: string;
  Extension?: string;
  UsuarioModificacionId?: number;
}

export interface CuentaBancariaMid {
  Id?: number;
  EntidadBancariaId?: number;
  TipoCuentaId?: number;
  NumeroCuenta?: string;
  ContactoId?: number;
  MontoCapitalAutorizado?: number;
  UsuarioModificacionId?: number;
}

export interface DocumentoMid {
  TipoDocumentoId?: number;
  Enlace?: string;
}

export interface ProveedorNaturalMid {
  PaisNacimientoId?: number;
  Cargo?: number;
  MedicinaPrepagada?: boolean;
  ValorUvtPrepagada?: number;
  InteresViviendaAfc?: number;
  DependienteHijoMejorEdad?: boolean;
  DependienteHijoMenos23Estudiando?: boolean;
  DependienteHijoMas23Discapacitado?: boolean;
  DependienteConyuge?: boolean;
  DependientePadreOHermano?: boolean;
  Pensionado?: boolean;
  ValorAfc?: number;
  ResponsableIva?: boolean;
  ResideColombia?: boolean;
  PensionVoluntaria?: boolean;
  ValorPensionVoluntaria?: number;
  ExperienciaLaboral?: number;
  ExperienciaProfesional?: number;
  UsuarioModificacionId?: number;
}

export interface ProveedorJuridicoMid {
  ProcedenciaEmpresaId?: number;
  CiudadOrigenId?: number;
  PaisOrigenId?: number;
  CodigoPostal?: string;
  TipoConformacionId?: number;
  ExclusividadProducto?: boolean;
  RegimenContributivo?: number;
  Pyme?: boolean;
  RegistroMercantil?: boolean;
  SujetoRetencion?: boolean;
  AgenteRetenedor?: boolean;
  ResponsableIca?: boolean;
  ResponsableIva?: boolean;
  UsuarioModificacionId?: number;
}

interface ProveedorMidBase {
  DescripcionPortafolio?: string | null;
  Tercero?: TerceroMid;
  Contacto?: ContactoMid[];
  CuentaBancaria?: CuentaBancariaMid[];
  ActividadEconomicaProveedor?: Array<{
    ActividadEconomicaId: number;
    UsuarioModificacionId?: number;
  }>;
}

export interface ProveedorNaturalMidRequest extends ProveedorMidBase {
  TipoProveedor: number;
  ProveedorNatural?: ProveedorNaturalMid;
}

export interface ProveedorJuridicoMidRequest extends ProveedorMidBase {
  TipoProveedor: number;
  ProveedorJuridico?: ProveedorJuridicoMid;
}

export type NuevoProveedorNaturalMidPayload = Omit<
  ProveedorNaturalMidRequest,
  "TipoProveedor"
>;

export type NuevoProveedorJuridicoMidPayload = Omit<
  ProveedorJuridicoMidRequest,
  "TipoProveedor"
>;

export interface ConsultaProveedorPorIdMidRequest {
  ProveedorId: number;
  Fields: string[];
}

export interface ConsultaProveedorTerceroMidRequest {
  TerceroId: number;
  Fields: string[];
}

export interface TerceroMidActualizacion extends TerceroMid {
  Id?: number;
}

export interface CuentaBancariaMidActualizacion extends CuentaBancariaMid {
  Id?: number;
}

export interface ProveedorNaturalMidActualizacion
  extends ProveedorNaturalMid {
  Id?: number;
}

export interface ProveedorJuridicoMidActualizacion
  extends ProveedorJuridicoMid {
  Id?: number;
}

interface ActualizacionProveedorMidBase {
  Id: number;
  TerceroId?: number;
  TipoProveedor: number;
  Tercero?: TerceroMidActualizacion;
  DescripcionPortafolio?: string | null;
  CuentaBancaria?: CuentaBancariaMidActualizacion[];
  ActividadEconomicaProveedor?: Array<{
    ActividadEconomicaId: number;
    UsuarioModificacionId?: number;
  }>;
}

export interface ActualizarProveedorNaturalMidPayload
  extends ActualizacionProveedorMidBase {
  ProveedorNatural?: ProveedorNaturalMidActualizacion;
}

export interface ActualizarProveedorJuridicoMidPayload
  extends ActualizacionProveedorMidBase {
  ProveedorJuridico?: ProveedorJuridicoMidActualizacion;
}

export interface ErrorMaterializacionMid {
  path?: string;
  service?: string;
  message?: string;
  kind?: string;
}

export interface ProveedorMidMaterializado {
  [propiedad: string]: unknown;
  Id?: number;
  TerceroId?: number;
  TipoProveedor?: string | null;
}

export interface RespuestaMid<TData = ProveedorMidMaterializado> {
  Success: boolean;
  Status: string;
  Message: string;
  Data: TData | null;
  MetaData?: {
    Errors?: ErrorMaterializacionMid[];
  };
}

export interface MapeoPayloadMid<TPayload> {
  payload: TPayload;
  omisiones: string[];
}

export interface DatosBasicosNaturalMidFields {
  PrimerNombre: string;
  SegundoNombre: string;
  PrimerApellido: string;
  SegundoApellido: string;
  FechaNacimiento?: string;
  LugarOrigen?: number | null;
  TipoContribuyenteId: number;
}

export interface DatosIdentificacionNaturalMidFields {
  Numero: string;
  TipoDocumentoId: number;
  CiudadExpedicion?: number | null;
  FechaExpedicion?: string | null;
  DigitoVerificacion?: number | null;
}

export interface DatosBasicosNaturalMidRequest {
  DatosBasicos: DatosBasicosNaturalMidFields;
  DatosIdentificacion: DatosIdentificacionNaturalMidFields;
}

export interface DatosBasicosNaturalMidUpdateRequest {
  DatosBasicos: DatosBasicosNaturalMidFields;
  DatosIdentificacion: DatosIdentificacionNaturalMidFields;
}

export interface DatosBasicosJuridicaMidFields {
  RazonSocial: string;
  LugarOrigen?: number | null;
  TipoContribuyenteId: number;
}

export interface DatosIdentificacionJuridicaMidFields {
  Numero: string;
  TipoDocumentoId: number;
  CiudadExpedicion?: number | null;
  FechaExpedicion?: string | null;
  DigitoVerificacion: number;
}

export interface DatosBasicosJuridicaMidRequest {
  DatosBasicos: DatosBasicosJuridicaMidFields;
  DatosIdentificacion: DatosIdentificacionJuridicaMidFields;
}

export interface DatosBasicosJuridicaMidUpdateRequest {
  DatosBasicos: DatosBasicosJuridicaMidFields;
  DatosIdentificacion: DatosIdentificacionJuridicaMidFields;
}

export interface CuentaBancariaMidRequest {
  TerceroId: number;
  CuentaBancaria: Array<{
    Id?: number;
    EntidadBancariaId: number;
    TipoCuentaId: number;
    NumeroCuenta: string;
    MontoCapitalAutorizado?: number;
    Activo?: boolean;
  }>;
  ContactoPago?: {
    ValorEspecifico: string;
  };
  AutorizacionGiro?: boolean;
  TipoConformacionCuenta?: string;
}

// ---------------------------------------------------------------------------
// Dominio 2 - Caracterización
// ---------------------------------------------------------------------------

export interface InfoComplementariaTerceroMidInput {
  Id?: number;
  InfoComplementariaId?: number;
  CodigoInfoComplementaria?: string;
  CodigoGrupoInfoComplementaria?: string;
  Dato?: unknown;
  InfoComplementariaTerceroPadreId?: number;
}

export interface PerfilProveedorMidInput {
  Id?: number;
  PerfilId?: number;
  CodigoPerfil?: string;
  Activo?: boolean;
}

export interface ContactoProveedorMidInput {
  Id?: number;
  TipoCanalContactoId: number;
  Proposito: string;
  ValorEspecifico: string;
  NombreContacto?: string;
  Extension?: string;
  Activo?: boolean;
}

export interface ActividadEconomicaProveedorMidInput {
  Id?: number;
  ActividadEconomicaId: number;
  Activo?: boolean;
}

export interface ProveedorNaturalMidInput {
  PaisNacimientoId?: number;
  Cargo?: string;
  MedicinaPrepagada?: boolean;
  ValorUvtPrepagada?: number;
  InteresViviendaAfc?: number;
  DependienteHijoMejorEdad?: boolean;
  DependienteHijoMenos23Estudiando?: boolean;
  DependienteHijoMas23Discapacitado?: boolean;
  DependienteConyuge?: boolean;
  DependientePadreOHermano?: boolean;
  Pensionado?: boolean;
  ValorAfc?: number;
  ResponsableIva?: boolean;
  ResideColombia?: boolean;
  PensionVoluntaria?: boolean;
  ValorPensionVoluntaria?: number;
  ExperienciaLaboral?: number;
  ExperienciaProfesional?: number;
}

export interface RepresentanteMidInput {
  RepresentanteId?: number;
  TipoDocumentoId?: number;
  CodigoTipoDocumento?: string;
  Numero?: string;
  CargoId?: number;
  CodigoCargo?: string;
  PrimerNombre?: string;
  SegundoNombre?: string;
  PrimerApellido?: string;
  SegundoApellido?: string;
}

export interface ProveedorJuridicoMidInput {
  ProcedenciaEmpresaId?: number;
  CodigoProcedencia?: string;
  CiudadOrigenId?: number;
  PaisOrigenId?: number;
  CodigoPostal?: string;
  TipoConformacionId?: number;
  CodigoTipoConformacion?: string;
  RegimenContributivo?: number;
  CodigoRegimenContributivo?: string;
  ExclusividadProducto?: boolean;
  Pyme?: boolean;
  RegistroMercantil?: boolean;
  SujetoRetencion?: boolean;
  AgenteRetenedor?: boolean;
  ResponsableIca?: boolean;
  ResponsableIva?: boolean;
}

export interface RegistroCaracterizacionNaturalMid {
  TerceroId: number;
  InfoComplementariaTercero?: InfoComplementariaTerceroMidInput[];
  ProveedorNatural?: ProveedorNaturalMidInput;
  PerfilProveedor?: PerfilProveedorMidInput[];
  Contacto?: ContactoProveedorMidInput[];
  ActividadEconomicaProveedor?: ActividadEconomicaProveedorMidInput[];
  DescripcionPortafolio?: string;
  Consentimiento?: boolean;
}

export interface RegistroCaracterizacionJuridicaMid {
  TerceroId: number;
  Representante?: RepresentanteMidInput;
  InfoComplementariaTercero?: InfoComplementariaTerceroMidInput[];
  ProveedorJuridico?: ProveedorJuridicoMidInput;
  PerfilProveedor?: PerfilProveedorMidInput[];
  Contacto?: ContactoProveedorMidInput[];
  ActividadEconomicaProveedor?: ActividadEconomicaProveedorMidInput[];
  DescripcionPortafolio?: string;
  Consentimiento?: boolean;
}

export interface AvanceProveedorMid {
  Dominio1: boolean;
  Dominio2: boolean;
  Dominio3: boolean;
  Documentos: boolean | null;
  Porcentaje: number;
  Faltantes: string[];
  Detalle: Record<string, boolean>;
}

export interface ConsultaProveedorMidData {
  TerceroId: number;
  TipoProveedor?: "NATURAL" | "JURIDICA" | null;
  DatosBasicos?: Record<string, unknown>;
  DatosIdentificacion?: Record<string, unknown>[];
  Proveedor?: Record<string, unknown>;
  ProveedorNatural?: Record<string, unknown>;
  ProveedorJuridico?: Record<string, unknown>;
  Representacion?: Record<string, unknown>;
  Representante?: Record<string, unknown>;
  InfoComplementariaTercero?: Record<string, unknown>[];
  PerfilProveedor?: Record<string, unknown>[];
  Contacto?: Record<string, unknown>[];
  ContactoPago?: Record<string, unknown>;
  ActividadEconomicaProveedor?: Record<string, unknown>[];
  CuentaBancaria?: Record<string, unknown>[];
  DescripcionPortafolio?: string | null;
  Consentimiento?: boolean | null;
  Avance?: AvanceProveedorMid;
}
