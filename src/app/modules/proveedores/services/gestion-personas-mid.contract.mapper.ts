import { FormControl, Validators } from "@angular/forms";
import { environment } from "../../../../environments/environment";
import {
  CuentaBancariaMidRequest,
  DatosBasicosJuridicaMidRequest,
  DatosBasicosJuridicaMidUpdateRequest,
  DatosBasicosNaturalMidRequest,
  DatosBasicosNaturalMidUpdateRequest,
  ProveedorMidMaterializado,
} from "./gestion-personas-mid.models";
import { resolverIdentificacionActivaMid } from "./gestion-personas-mid.mapper";

type Registro = Record<string, unknown>;

const CARACTERES_DE_CONTROL = /[\u0000-\u001F\u007F-\u009F]/;

export function esCorreoContactoPagoValido(valor: unknown): boolean {
  if (typeof valor !== "string") {
    return false;
  }
  const separador = valor.indexOf("@");
  if (
    separador <= 0
    || valor.indexOf("@", separador + 1) !== -1
    || valor.slice(0, separador).includes("..")
  ) {
    return false;
  }
  return Validators.email(new FormControl(valor)) === null;
}

function registro(valor: unknown, nombre: string): Registro {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    throw new Error(`No fue posible leer los datos de ${nombre}.`);
  }
  return valor as Registro;
}

function texto(datos: Registro, campo: string): string {
  const valor = datos[campo];
  if (typeof valor !== "string" || !valor.trim()) {
    throw new Error(`El campo ${campo} es obligatorio.`);
  }
  return valor.trim();
}

function textoOpcional(datos: Registro, campo: string): string {
  const valor = datos[campo];
  if (valor === undefined || valor === null || valor === "") {
    return "";
  }
  if (typeof valor !== "string") {
    throw new Error(`El campo ${campo} debe ser una cadena.`);
  }
  return valor.trim();
}

function textoConReglas(
  valor: string,
  campo: string,
  maximo: number,
  caracteresProhibidos?: RegExp,
): string {
  if (valor.length > maximo) {
    throw new Error(`El campo ${campo} no puede superar ${maximo} caracteres.`);
  }
  if (caracteresProhibidos?.test(valor)) {
    throw new Error(`El campo ${campo} contiene caracteres no permitidos.`);
  }
  return valor;
}

function textoLimitado(
  datos: Registro,
  campo: string,
  maximo: number,
  caracteresProhibidos?: RegExp,
): string {
  return textoConReglas(
    texto(datos, campo),
    campo,
    maximo,
    caracteresProhibidos,
  );
}

function textoOpcionalLimitado(
  datos: Registro,
  campo: string,
  maximo: number,
): string {
  return textoConReglas(textoOpcional(datos, campo), campo, maximo);
}

function contactoPagoOpcional(
  datos: Registro,
  campo: string,
): { ValorEspecifico: string } | undefined {
  const correo = textoOpcional(datos, campo);
  if (!correo) {
    return undefined;
  }
  textoConReglas(correo, campo, 100, /[,:\u0000-\u001F\u007F-\u009F]/);
  if (!esCorreoContactoPagoValido(correo)) {
    throw new Error(`El campo ${campo} debe ser un correo válido.`);
  }
  return { ValorEspecifico: correo };
}

function entero(valor: unknown, campo: string, minimo = 1): number {
  const numero = typeof valor === "number"
    ? valor
    : typeof valor === "string" && /^\d+$/.test(valor.trim())
      ? Number(valor.trim())
      : Number.NaN;
  if (!Number.isSafeInteger(numero) || numero < minimo) {
    throw new Error(`El campo ${campo} debe ser un entero válido.`);
  }
  return numero;
}

function enteroOpcional(
  valor: unknown,
  campo: string,
  minimo = 1,
): number | undefined {
  if (valor === undefined || valor === null || valor === "") {
    return undefined;
  }
  return entero(valor, campo, minimo);
}

function fechaOpcional(datos: Registro, campo: string): string | undefined {
  const valor = datos[campo];
  if (valor === undefined || valor === null || valor === "") {
    return undefined;
  }
  if (typeof valor !== "string") {
    throw new Error(`El campo ${campo} debe tener formato AAAA-MM-DD.`);
  }
  /*
   * El MID puede devolver la fecha como `YYYY-MM-DD` o como timestamp
   * (`YYYY-MM-DDTHH:mm:ssZ`, `YYYY-MM-DD HH:mm:ss...`). El contrato del
   * formulario solo admite la parte de fecha.
   */
  const fechaTexto = valor.length > 10 ? valor.slice(0, 10) : valor;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaTexto)) {
    throw new Error(`El campo ${campo} debe tener formato AAAA-MM-DD.`);
  }
  const fecha = new Date(`${fechaTexto}T00:00:00Z`);
  if (
    Number.isNaN(fecha.getTime())
    || fecha.toISOString().slice(0, 10) !== fechaTexto
  ) {
    throw new Error(`El campo ${campo} no contiene una fecha válida.`);
  }
  const ahora = new Date();
  const hoy = [
    ahora.getFullYear(),
    String(ahora.getMonth() + 1).padStart(2, "0"),
    String(ahora.getDate()).padStart(2, "0"),
  ].join("-");
  if (fechaTexto > hoy) {
    throw new Error(`El campo ${campo} no puede ser una fecha futura.`);
  }
  return `${fechaTexto}T00:00:00Z`;
}

function monto(valor: unknown, campo: string): number {
  const numero = typeof valor === "number"
    ? valor
    : typeof valor === "string" && valor.trim()
      ? Number(valor)
      : Number.NaN;
  if (!Number.isFinite(numero) || numero < 0 || numero >= 10_000_000_000_000) {
    throw new Error(`El campo ${campo} debe ser un monto válido.`);
  }
  return numero;
}

function montoOpcional(valor: unknown, campo: string): number | undefined {
  if (
    valor === undefined
    || valor === null
    || (typeof valor === "string" && !valor.trim())
  ) {
    return undefined;
  }
  return monto(valor, campo);
}

function datosBasicosNatural(
  identificacion: Registro,
): DatosBasicosNaturalMidRequest["DatosBasicos"] {
  const datosBasicos: DatosBasicosNaturalMidRequest["DatosBasicos"] = {
    PrimerNombre: textoLimitado(identificacion, "primerNombre", 100),
    SegundoNombre: textoOpcionalLimitado(identificacion, "segundoNombre", 100),
    PrimerApellido: textoLimitado(identificacion, "primerApellido", 100),
    SegundoApellido: textoOpcionalLimitado(identificacion, "segundoApellido", 100),
    TipoContribuyenteId: environment.MID_TIPO_CONTRIBUYENTE_NATURAL,
  };
  const fechaNacimiento = fechaOpcional(identificacion, "fechaNacimiento");
  const lugarOrigen = enteroOpcional(identificacion["paisNacimiento"], "LugarOrigen");
  if (fechaNacimiento !== undefined) {
    datosBasicos.FechaNacimiento = fechaNacimiento;
  }
  if (lugarOrigen !== undefined) {
    datosBasicos.LugarOrigen = lugarOrigen;
  }
  return datosBasicos;
}

function camposIdentificacionNatural(
  identificacion: Registro,
): Pick<
  DatosBasicosNaturalMidRequest["DatosIdentificacion"],
  "CiudadExpedicion" | "FechaExpedicion" | "DigitoVerificacion"
> {
  const campos: Pick<
    DatosBasicosNaturalMidRequest["DatosIdentificacion"],
    "CiudadExpedicion" | "FechaExpedicion" | "DigitoVerificacion"
  > = {};
  const ciudadExpedicion = enteroOpcional(
    identificacion["ciudadExpedicion"],
    "CiudadExpedicion",
  );
  const fechaExpedicion = fechaOpcional(identificacion, "fechaExpedicion");
  const digitoVerificacion = enteroOpcional(identificacion["dv"], "DigitoVerificacion", 0);
  if (ciudadExpedicion !== undefined) {
    campos.CiudadExpedicion = ciudadExpedicion;
  }
  if (fechaExpedicion !== undefined) {
    campos.FechaExpedicion = fechaExpedicion;
  }
  if (digitoVerificacion !== undefined) {
    campos.DigitoVerificacion = digitoVerificacion;
  }
  return campos;
}

function identificacionOriginalConsultada(
  datos: ProveedorMidMaterializado,
): Registro {
  const tercero = registro(datos["Tercero"], "Tercero");
  return resolverIdentificacionActivaMid(tercero["DatosIdentificacion"]);
}

function idOriginal(valor: unknown, campo: string): number {
  const id = typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? registro(valor, campo)["Id"]
    : valor;
  return entero(id, campo);
}

function textoOriginalLimitado(
  valor: unknown,
  campo: string,
  maximo: number,
  caracteresProhibidos?: RegExp,
  recortarSoloParaValidar = false,
): string {
  if (typeof valor !== "string" || valor.length === 0) {
    throw new Error(`La consulta no devolvió un ${campo} original válido.`);
  }
  const valorValidado = recortarSoloParaValidar ? valor.trim() : valor;
  if (!valorValidado) {
    throw new Error(`La consulta no devolvió un ${campo} original válido.`);
  }
  textoConReglas(valorValidado, campo, maximo, caracteresProhibidos);
  return valor;
}

function textoOriginalOpcionalLimitado(
  valor: unknown,
  campo: string,
  maximo: number,
): string {
  if (valor === undefined || valor === null || valor === "") {
    return "";
  }
  if (typeof valor !== "string") {
    throw new Error(`La consulta no devolvió un ${campo} original válido.`);
  }
  if (!valor.trim()) {
    return "";
  }
  textoConReglas(valor, campo, maximo);
  return valor;
}

function datosBasicosNaturalActualizacion(
  identificacion: Registro,
  datosConsultados: ProveedorMidMaterializado,
): DatosBasicosNaturalMidRequest["DatosBasicos"] {
  const tercero = registro(datosConsultados["Tercero"], "Tercero");
  const datosBasicos: DatosBasicosNaturalMidRequest["DatosBasicos"] = {
    PrimerNombre: textoOriginalLimitado(
      tercero["PrimerNombre"],
      "PrimerNombre",
      100,
    ),
    SegundoNombre: textoOriginalOpcionalLimitado(
      tercero["SegundoNombre"],
      "SegundoNombre",
      100,
    ),
    PrimerApellido: textoOriginalLimitado(
      tercero["PrimerApellido"],
      "PrimerApellido",
      100,
    ),
    SegundoApellido: textoOriginalOpcionalLimitado(
      tercero["SegundoApellido"],
      "SegundoApellido",
      100,
    ),
    TipoContribuyenteId: environment.MID_TIPO_CONTRIBUYENTE_NATURAL,
  };
  const fechaNacimiento = fechaOpcional(identificacion, "fechaNacimiento");
  if (fechaNacimiento !== undefined) {
    datosBasicos.FechaNacimiento = fechaNacimiento;
  }
  const lugarOrigen = enteroOpcional(identificacion["paisNacimiento"], "LugarOrigen");
  if (lugarOrigen !== undefined) {
    datosBasicos.LugarOrigen = lugarOrigen;
  }
  return datosBasicos;
}

function datosBasicosJuridica(
  formulario: Registro,
): DatosBasicosJuridicaMidRequest["DatosBasicos"] {
  const datos: DatosBasicosJuridicaMidRequest["DatosBasicos"] = {
    RazonSocial: textoLimitado(
      formulario,
      "razonSocial",
      255,
      CARACTERES_DE_CONTROL,
    ),
    TipoContribuyenteId: environment.MID_TIPO_CONTRIBUYENTE_JURIDICA,
  };
  const lugarOrigen = enteroOpcional(formulario["paisOrigen"], "LugarOrigen");
  if (lugarOrigen !== undefined) {
    datos.LugarOrigen = lugarOrigen;
  }
  return datos;
}

export function mapearDatosBasicosNaturalMid(
  valor: unknown,
): DatosBasicosNaturalMidRequest {
  const formulario = registro(valor, "persona natural");
  const identificacion = registro(formulario["identificacion"], "identificación");
  return {
    DatosBasicos: datosBasicosNatural(identificacion),
    DatosIdentificacion: {
      Numero: textoLimitado(
        identificacion,
        "numeroDocumento",
        50,
        /[\s,:\u0000-\u001F\u007F-\u009F]/,
      ),
      TipoDocumentoId: entero(identificacion["tipoDocumento"], "TipoDocumentoId"),
      ...camposIdentificacionNatural(identificacion),
    },
  };
}

export function mapearActualizacionDatosBasicosNaturalMid(
  valor: unknown,
  datosConsultados: ProveedorMidMaterializado,
): DatosBasicosNaturalMidUpdateRequest {
  const formulario = registro(valor, "persona natural");
  const identificacion = registro(formulario["identificacion"], "identificación");
  const identificacionOriginal = identificacionOriginalConsultada(datosConsultados);
  return {
    DatosBasicos: datosBasicosNaturalActualizacion(
      identificacion,
      datosConsultados,
    ),
    DatosIdentificacion: {
      Numero: textoOriginalLimitado(
        identificacionOriginal["Numero"],
        "Numero",
        50,
        /[\s,:\u0000-\u001F\u007F-\u009F]/,
        true,
      ),
      TipoDocumentoId: idOriginal(
        identificacionOriginal["TipoDocumentoId"],
        "TipoDocumentoId",
      ),
      ...camposIdentificacionNatural(identificacion),
    },
  };
}

export function mapearDatosBasicosJuridicaMid(
  valor: unknown,
): DatosBasicosJuridicaMidRequest {
  const formulario = registro(valor, "persona jurídica");
  return {
    DatosBasicos: datosBasicosJuridica(formulario),
    DatosIdentificacion: {
      Numero: textoLimitado(formulario, "nit", 50, /\D/),
      TipoDocumentoId: environment.MID_TIPO_DOCUMENTO_NIT,
      DigitoVerificacion: entero(
        formulario["digitoVerificacion"],
        "DigitoVerificacion",
        0,
      ),
    },
  };
}

export function mapearActualizacionDatosBasicosJuridicaMid(
  valor: unknown,
  datosConsultados: ProveedorMidMaterializado,
): DatosBasicosJuridicaMidUpdateRequest {
  const formulario = registro(valor, "persona jurídica");
  const identificacionOriginal = identificacionOriginalConsultada(datosConsultados);
  const tipoDocumentoId = idOriginal(
    identificacionOriginal["TipoDocumentoId"],
    "TipoDocumentoId",
  );
  if (tipoDocumentoId !== environment.MID_TIPO_DOCUMENTO_NIT) {
    throw new Error(
      "La identificación activa consultada no corresponde al tipo documental NIT configurado.",
    );
  }
  return {
    DatosBasicos: datosBasicosJuridica(formulario),
    DatosIdentificacion: {
      Numero: textoOriginalLimitado(
        identificacionOriginal["Numero"],
        "Numero",
        50,
        /\D/,
      ),
      TipoDocumentoId: tipoDocumentoId,
      DigitoVerificacion: entero(
        formulario["digitoVerificacion"],
        "DigitoVerificacion",
        0,
      ),
    },
  };
}

export function mapearCuentaBancariaNaturalMid(
  valor: unknown,
  terceroId: number,
  cuentaBancariaId?: number,
): CuentaBancariaMidRequest {
  const formulario = registro(valor, "cuenta bancaria natural");
  const afiliaciones = registro(formulario["afiliacionesFinanzas"], "finanzas");
  const cuentaBancaria: CuentaBancariaMidRequest["CuentaBancaria"][number] = {
    EntidadBancariaId: entero(afiliaciones["entidadBancaria"], "EntidadBancariaId"),
    TipoCuentaId: entero(afiliaciones["tipoCuenta"], "TipoCuentaId"),
    NumeroCuenta: textoLimitado(
      afiliaciones,
      "numeroCuentaBancaria",
      50,
      /[,:\u0000-\u001F\u007F-\u009F]/,
    ),
  };
  const montoCapitalAutorizado = montoOpcional(
    afiliaciones["capitalAutorizadoPatrimonio"],
    "MontoCapitalAutorizado",
  );
  if (montoCapitalAutorizado !== undefined) {
    cuentaBancaria.MontoCapitalAutorizado = montoCapitalAutorizado;
  }
  const id = enteroOpcional(cuentaBancariaId, "CuentaBancaria.Id");
  if (id !== undefined) {
    cuentaBancaria.Id = id;
  }
  const request: CuentaBancariaMidRequest = {
    TerceroId: entero(terceroId, "TerceroId"),
    CuentaBancaria: [cuentaBancaria],
  };
  const contactoPago = contactoPagoOpcional(
    afiliaciones,
    "correoNotificacionesTesoreria",
  );
  if (contactoPago) {
    request.ContactoPago = contactoPago;
  }
  const autorizacion = afiliaciones["autorizacionGiro"];
  if (typeof autorizacion === "boolean") {
    request.AutorizacionGiro = autorizacion;
  }
  return request;
}

export function mapearCuentaBancariaJuridicaMid(
  valor: unknown,
  terceroId: number,
  codigoTipoConformacion?: string,
  cuentaBancariaId?: number,
): CuentaBancariaMidRequest {
  const formulario = registro(valor, "cuenta bancaria jurídica");
  if (
    codigoTipoConformacion !== undefined
    && !["INDIVIDUAL_PRINCIPAL", "CONJUNTA_MANCOMUNADA", "CONSORCIO_UT"]
      .includes(codigoTipoConformacion)
  ) {
    throw new Error("Seleccione un tipo de conformación de cuenta válido.");
  }
  const cuentaBancaria: CuentaBancariaMidRequest["CuentaBancaria"][number] = {
    EntidadBancariaId: entero(formulario["banco"], "EntidadBancariaId"),
    TipoCuentaId: entero(formulario["tipoCuenta"], "TipoCuentaId"),
    NumeroCuenta: textoLimitado(
      formulario,
      "numeroCuenta",
      50,
      /[,:\u0000-\u001F\u007F-\u009F]/,
    ),
  };
  const montoCapitalAutorizado = montoOpcional(
    formulario["capitalAutorizado"],
    "MontoCapitalAutorizado",
  );
  if (montoCapitalAutorizado !== undefined) {
    cuentaBancaria.MontoCapitalAutorizado = montoCapitalAutorizado;
  }
  const id = enteroOpcional(cuentaBancariaId, "CuentaBancaria.Id");
  if (id !== undefined) {
    cuentaBancaria.Id = id;
  }
  const request: CuentaBancariaMidRequest = {
    TerceroId: entero(terceroId, "TerceroId"),
    CuentaBancaria: [cuentaBancaria],
  };
  const contactoPago = contactoPagoOpcional(formulario, "correoPagos");
  if (contactoPago) {
    request.ContactoPago = contactoPago;
  }
  if (codigoTipoConformacion !== undefined) {
    request.TipoConformacionCuenta = codigoTipoConformacion;
  }
  return request;
}
