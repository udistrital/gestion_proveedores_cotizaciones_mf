import {
  HttpClient,
  HttpErrorResponse,
  HttpParams,
  HttpResponse,
} from "@angular/common/http";
import { Injectable } from "@angular/core";
import { catchError, defer, map, Observable, switchMap, throwError } from "rxjs";
import { environment } from "src/environments/environment";
import {
  ActualizarProveedorJuridicoMidPayload,
  ActualizarProveedorNaturalMidPayload,
  ConsultaProveedorMidRequest,
  ConsultaProveedorTerceroMidRequest,
  CuentaBancariaMidRequest,
  DatosBasicosJuridicaMidRequest,
  DatosBasicosJuridicaMidUpdateRequest,
  DatosBasicosNaturalMidRequest,
  DatosBasicosNaturalMidUpdateRequest,
  ErrorMaterializacionMid,
  NuevoProveedorJuridicoMidPayload,
  NuevoProveedorNaturalMidPayload,
  ProveedorJuridicoMidRequest,
  ProveedorMidMaterializado,
  ProveedorNaturalMidRequest,
  RegistroCaracterizacionJuridicaMid,
  RegistroCaracterizacionNaturalMid,
  RespuestaMid,
} from "./gestion-personas-mid.models";

export class GestionPersonasMidConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GestionPersonasMidConfigurationError";
  }
}

export class GestionPersonasMidProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GestionPersonasMidProtocolError";
  }
}

export class GestionPersonasMidStatusMismatchError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly respuesta: RespuestaMid,
  ) {
    super(
      `El código HTTP ${httpStatus} no coincide con Status ${respuesta.Status} del MID.`,
    );
    this.name = "GestionPersonasMidStatusMismatchError";
  }
}

export class GestionPersonasMidCatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GestionPersonasMidCatalogError";
  }
}

export interface ResultadoEnvioMid {
  tipo: "success" | "partial" | "rejected" | "indeterminate" | "error";
  mensaje: string;
  detalle: string;
  proveedorId?: number;
  terceroId?: number;
  cuentaBancariaId?: number;
  respuesta?: RespuestaMid;
}

type OperacionMid = "registro" | "consulta" | "actualizacion";
type OperacionContratoMid = "registro" | "actualizacion";

function nombreOperacion(operacion: OperacionMid): string {
  switch (operacion) {
    case "consulta":
      return "la consulta";
    case "actualizacion":
      return "la actualización";
    default:
      return "el registro";
  }
}

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function enteroOpcional(
  datos: Record<string, unknown>,
  campo: string,
): number | undefined {
  const valor = datos[campo];
  if (valor === undefined) {
    return undefined;
  }
  if (typeof valor !== "number" || !Number.isSafeInteger(valor) || valor <= 0) {
    throw new GestionPersonasMidProtocolError(
      `La respuesta del MID contiene un ${campo} inválido.`,
    );
  }
  return valor;
}

function interpretarRespuestaMid(valor: unknown): RespuestaMid {
  if (!esRegistro(valor)) {
    throw new GestionPersonasMidProtocolError(
      "El MID devolvió una respuesta que no corresponde al envelope documentado.",
    );
  }
  if (
    typeof valor["Success"] !== "boolean"
    || typeof valor["Status"] !== "string"
    || typeof valor["Message"] !== "string"
  ) {
    throw new GestionPersonasMidProtocolError(
      "La respuesta del MID no contiene Success, Status y Message con los tipos documentados.",
    );
  }

  let data: ProveedorMidMaterializado | null = null;
  const valorData = valor["Data"];
  if (valorData !== null) {
    if (!esRegistro(valorData)) {
      throw new GestionPersonasMidProtocolError(
        "La respuesta del MID contiene un Data que no es un objeto.",
      );
    }
    const id = enteroOpcional(valorData, "Id");
    const terceroId = enteroOpcional(valorData, "TerceroId");
    const tipoProveedor = valorData["TipoProveedor"];
    if (
      tipoProveedor !== undefined
      && tipoProveedor !== null
      && typeof tipoProveedor !== "string"
    ) {
      throw new GestionPersonasMidProtocolError(
        "La respuesta del MID contiene un TipoProveedor que no es texto ni null.",
      );
    }
    data = {};
    for (const campo of Object.keys(valorData)) {
      data[campo] = valorData[campo];
    }
    if (id !== undefined) {
      data.Id = id;
    }
    if (terceroId !== undefined) {
      data.TerceroId = terceroId;
    }
    if (tipoProveedor !== undefined) {
      data.TipoProveedor = tipoProveedor;
    }
  }

  let errores: ErrorMaterializacionMid[] | undefined;
  const valorMetaData = valor["MetaData"];
  if (valorMetaData !== undefined) {
    if (!esRegistro(valorMetaData)) {
      throw new GestionPersonasMidProtocolError(
        "La respuesta del MID contiene MetaData con una estructura inválida.",
      );
    }
    const valorErrores = valorMetaData["Errors"];
    if (valorErrores !== undefined) {
      if (!Array.isArray(valorErrores)) {
        throw new GestionPersonasMidProtocolError(
          "La respuesta del MID contiene MetaData.Errors con una estructura inválida.",
        );
      }
      errores = valorErrores.map((error) => {
        if (!esRegistro(error)) {
          throw new GestionPersonasMidProtocolError(
            "La respuesta del MID contiene un error de materialización inválido.",
          );
        }
        const entrada: {
          path?: string;
          service?: string;
          message?: string;
          kind?: string;
        } = {};
        for (const campo of ["path", "service", "message", "kind"] as const) {
          const contenido = error[campo];
          if (contenido !== undefined) {
            if (typeof contenido !== "string") {
              throw new GestionPersonasMidProtocolError(
                `La respuesta del MID contiene ${campo} con un tipo inválido.`,
              );
            }
            entrada[campo] = contenido;
          }
        }
        return entrada;
      });
    }
  }

  const respuesta: RespuestaMid = {
    Success: valor["Success"],
    Status: valor["Status"],
    Message: valor["Message"],
    Data: data,
  };
  if (errores !== undefined) {
    respuesta.MetaData = { Errors: errores };
  }
  return respuesta;
}

function interpretarRespuestaHttpMid(
  response: HttpResponse<unknown>,
): RespuestaMid {
  const respuesta = interpretarRespuestaMid(response.body);
  if (respuesta.Status !== String(response.status)) {
    throw new GestionPersonasMidStatusMismatchError(
      response.status,
      respuesta,
    );
  }
  return respuesta;
}

function idPositivo(valor: unknown): number | undefined {
  return typeof valor === "number"
    && Number.isSafeInteger(valor)
    && valor > 0
    ? valor
    : undefined;
}

function idEnResultado(
  data: ProveedorMidMaterializado | null,
  entidad: string,
): number | undefined {
  const resultado = data?.["Resultado"];
  if (!esRegistro(resultado)) {
    return undefined;
  }
  for (const nombreLista of ["Creados", "Reutilizados", "Actualizados"]) {
    const lista = resultado[nombreLista];
    if (!Array.isArray(lista)) {
      continue;
    }
    for (const item of lista) {
      if (esRegistro(item) && item["Entidad"] === entidad) {
        const id = idPositivo(item["Id"]);
        if (id !== undefined) {
          return id;
        }
      }
    }
  }
  return undefined;
}

function idCuentaBancaria(
  data: ProveedorMidMaterializado | null,
): number | undefined {
  const cuentas = data?.["CuentaBancaria"];
  if (Array.isArray(cuentas)) {
    for (const cuenta of cuentas) {
      if (esRegistro(cuenta)) {
        const id = idPositivo(cuenta["Id"]);
        if (id !== undefined) {
          return id;
        }
      }
    }
  }
  return idEnResultado(data, "CuentaBancaria");
}

function resumirDiscrepanciaStatus(
  httpStatus: number,
  respuesta: RespuestaMid,
): ResultadoEnvioMid {
  const terceroId =
    respuesta.Data?.TerceroId
    ?? idEnResultado(respuesta.Data, "Tercero");
  const proveedorId = idPositivo(respuesta.Data?.["ProveedorId"]);
  const cuentaId = idCuentaBancaria(respuesta.Data);
  const ids = [
    proveedorId !== undefined ? `ProveedorId: ${proveedorId}.` : "",
    typeof terceroId === "number" ? `TerceroId: ${terceroId}.` : "",
    cuentaId !== undefined ? `CuentaBancaria.Id: ${cuentaId}.` : "",
  ].filter(Boolean);
  return {
    tipo: "indeterminate",
    mensaje: "El código HTTP no coincide con el Status del MID.",
    detalle: [
      `HTTP ${httpStatus}; Status ${respuesta.Status}. No se avanzará automáticamente.`,
      ...ids,
      ...(respuesta.MetaData?.Errors?.map((error) =>
        [error.path, error.service, error.message, error.kind]
          .filter((parte): parte is string => Boolean(parte))
          .join(" · "),
      ) ?? []),
    ].join(" "),
    ...(proveedorId !== undefined ? { proveedorId } : {}),
    ...(typeof terceroId === "number" ? { terceroId } : {}),
    ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
    respuesta,
  };
}

function conservarEnvelopeErrorMid(
  resultado: ResultadoEnvioMid,
  respuesta: RespuestaMid,
): ResultadoEnvioMid {
  const terceroId =
    respuesta.Data?.TerceroId
    ?? idEnResultado(respuesta.Data, "Tercero");
  const proveedorId = idPositivo(respuesta.Data?.["ProveedorId"]);
  const cuentaId = idCuentaBancaria(respuesta.Data);
  return {
    ...resultado,
    ...(resultado.proveedorId === undefined && proveedorId !== undefined
      ? { proveedorId }
      : {}),
    ...(resultado.terceroId === undefined && typeof terceroId === "number"
      ? { terceroId }
      : {}),
    ...(resultado.cuentaBancariaId === undefined && cuentaId !== undefined
      ? { cuentaBancariaId: cuentaId }
      : {}),
    respuesta,
  };
}

function mensajeDeEnvelope(error: unknown): string | undefined {
  if (!esRegistro(error)) {
    return undefined;
  }
  const message = error["Message"];
  return typeof message === "string" && message.trim()
    ? message.trim()
    : undefined;
}

export function resumirRespuestaMid(
  respuesta: RespuestaMid,
  omisiones: readonly string[],
  operacion: OperacionMid = "registro",
): ResultadoEnvioMid {
  const proveedorId = respuesta.Data?.Id;
  const terceroId = respuesta.Data?.TerceroId;
  const ids = [
    proveedorId !== undefined ? `Id del proveedor: ${proveedorId}.` : "",
    terceroId !== undefined ? `TerceroId: ${terceroId}.` : "",
  ].filter(Boolean);
  const avisos = respuesta.MetaData?.Errors?.map((error) =>
    [error.path, error.service, error.message, error.kind]
      .filter((parte): parte is string => Boolean(parte))
      .join(" · "),
  ) ?? [];
  const detalle = [...ids, ...avisos, ...omisiones].join(" ");

  if (!respuesta.Success) {
    return {
      tipo: "rejected",
      mensaje: respuesta.Message,
      detalle: detalle || `Respuesta del MID: ${respuesta.Status}.`,
    };
  }

  if (respuesta.Status !== "200" && respuesta.Status !== "206") {
    return {
      tipo: operacion === "consulta" ? "error" : "indeterminate",
      mensaje: "El MID devolvió un estado de éxito no documentado.",
      detalle: operacion === "consulta"
        ? `Status recibido: ${respuesta.Status}. La consulta no se considera válida.`
        : `Status recibido: ${respuesta.Status}. Verifique ${nombreOperacion(operacion)} antes de repetir la solicitud.`,
      proveedorId,
      terceroId,
    };
  }

  if (respuesta.Status === "200" && proveedorId === undefined) {
    return {
      tipo: operacion === "consulta" ? "error" : "indeterminate",
      mensaje: "El MID respondió éxito, pero no devolvió el Id del proveedor.",
      detalle: operacion === "consulta"
        ? `${respuesta.Message} La consulta no se puede asociar al proveedor solicitado.`
        : `${respuesta.Message} Verifique ${nombreOperacion(operacion)} antes de repetir la solicitud. ${detalle}`,
      terceroId,
    };
  }

  if (respuesta.Status === "206" || avisos.length > 0) {
    return {
      tipo: "partial",
      mensaje: respuesta.Message,
      detalle: [
        `${operacion === "consulta" ? "Consulta" : operacion === "actualizacion" ? "Actualización" : "Registro"} parcial; revise los avisos antes de continuar.`,
        ...ids,
        ...avisos,
        ...omisiones,
      ].join(" "),
      proveedorId,
      terceroId,
    };
  }

  return {
    tipo: "success",
    mensaje: respuesta.Message,
    detalle: detalle || `El MID confirmó ${nombreOperacion(operacion)}.`,
    proveedorId,
    terceroId,
  };
}

export function resumirRespuestaContratoMid(
  respuesta: RespuestaMid,
  operacion: OperacionContratoMid,
  requiereProveedorId = false,
): ResultadoEnvioMid {
  const terceroId =
    respuesta.Data?.TerceroId
    ?? idEnResultado(respuesta.Data, "Tercero");
  const proveedorIdBruto = respuesta.Data?.["ProveedorId"];
  const proveedorId = typeof proveedorIdBruto === "number"
    && Number.isSafeInteger(proveedorIdBruto)
    && proveedorIdBruto > 0
    ? proveedorIdBruto
    : undefined;
  const cuentaId = idCuentaBancaria(respuesta.Data);
  const erroresMaterializacion = respuesta.MetaData?.Errors ?? [];
  const avisos = erroresMaterializacion.map((error) =>
    [error.path, error.service, error.message, error.kind]
      .filter((parte): parte is string => Boolean(parte))
      .join(" · "),
  );
  const detalleErrores = avisos.filter(Boolean).join(" ");
  const ids = [
    typeof proveedorId === "number" ? `Id del proveedor: ${proveedorId}.` : "",
    terceroId !== undefined ? `TerceroId: ${terceroId}.` : "",
    cuentaId !== undefined ? `Id de cuenta bancaria: ${cuentaId}.` : "",
  ].filter(Boolean);
  const detalle = [...ids, ...avisos].join(" ");

  if (respuesta.Status === "206") {
    if (respuesta.Success) {
      return {
        tipo: "indeterminate",
        mensaje: "El MID devolvió un envelope contradictorio para HTTP 206.",
        detalle: [
          "El contrato exige Success:false para Status 206.",
          "Verifique el estado antes de repetir la operación.",
          detalle,
          proveedorIdBruto !== undefined && proveedorId === undefined
            ? "El MID también devolvió un ProveedorId inválido."
            : "",
        ].filter(Boolean).join(" "),
        ...(typeof proveedorId === "number" ? { proveedorId } : {}),
        ...(typeof terceroId === "number" ? { terceroId } : {}),
        ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
        respuesta,
      };
    }
    return {
      tipo: "partial",
      mensaje: respuesta.Message,
      detalle: [
        detalle || "El MID informó una escritura parcial; no repita la operación automáticamente.",
        proveedorIdBruto !== undefined && proveedorId === undefined
          ? "El MID también devolvió un ProveedorId inválido."
          : "",
      ].filter(Boolean).join(" "),
      ...(typeof proveedorId === "number" ? { proveedorId } : {}),
      ...(typeof terceroId === "number" ? { terceroId } : {}),
      ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
      respuesta,
    };
  }
  if (proveedorIdBruto !== undefined && proveedorId === undefined) {
    return {
      tipo: "indeterminate",
      mensaje: "El MID devolvió un ProveedorId inválido.",
      detalle: [
        "Verifique el estado antes de repetir la operación.",
        detalleErrores,
      ].filter(Boolean).join(" "),
      ...(typeof terceroId === "number" ? { terceroId } : {}),
      ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
      respuesta,
    };
  }
  if (!respuesta.Success) {
    return {
      tipo: "rejected",
      mensaje: respuesta.Message,
      detalle: detalle || `El MID rechazó la operación (${respuesta.Status}).`,
      ...(typeof terceroId === "number" ? { terceroId } : {}),
      ...(proveedorId !== undefined ? { proveedorId } : {}),
      ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
      respuesta,
    };
  }
  if (respuesta.Status !== "200" && respuesta.Status !== "201") {
    return {
      tipo: "indeterminate",
      mensaje: "El MID devolvió un estado de éxito no documentado.",
      detalle: [
        `Status recibido: ${respuesta.Status}. Verifique el estado antes de repetir la operación.`,
        detalle,
      ].filter(Boolean).join(" "),
      ...(typeof terceroId === "number" ? { terceroId } : {}),
      ...(proveedorId !== undefined ? { proveedorId } : {}),
      ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
      respuesta,
    };
  }
  if (
    typeof terceroId !== "number"
    || !Number.isSafeInteger(terceroId)
    || terceroId <= 0
  ) {
    return {
      tipo: "indeterminate",
      mensaje: "El MID no devolvió un TerceroId válido.",
      detalle: [
        "Verifique el estado antes de repetir la operación.",
        detalleErrores,
      ].filter(Boolean).join(" "),
      respuesta,
      ...(proveedorId !== undefined ? { proveedorId } : {}),
      ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
    };
  }
  if (requiereProveedorId && proveedorId === undefined) {
    return {
      tipo: "indeterminate",
      mensaje: "El MID no devolvió un ProveedorId válido para la cuenta bancaria.",
      detalle: [
        "Verifique el estado antes de repetir la operación.",
        detalleErrores,
      ].filter(Boolean).join(" "),
      terceroId,
      respuesta,
      ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
    };
  }
  if (requiereProveedorId && cuentaId === undefined) {
    return {
      tipo: "indeterminate",
      mensaje: "El MID no devolvió un Id de cuenta bancaria válido.",
      detalle: [
        "Verifique el estado antes de repetir la operación.",
        detalleErrores,
      ].filter(Boolean).join(" "),
      terceroId,
      proveedorId,
      respuesta,
    };
  }
  const avisosDesconocidos = erroresMaterializacion.filter(
    (error) =>
      error.kind !== "ambiguous_match"
      && error.kind !== "not_persisted",
  );
  if (avisosDesconocidos.length > 0) {
    return {
      tipo: "indeterminate",
      mensaje: "El MID devolvió avisos cuya semántica no está definida en el contrato.",
      detalle: [
        detalle,
        "Se requiere aclarar estos avisos antes de confirmar el resultado.",
      ].filter(Boolean).join(" "),
      terceroId,
      ...(proveedorId !== undefined ? { proveedorId } : {}),
      ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
      respuesta,
    };
  }
  if (erroresMaterializacion.some((error) => error.kind === "not_persisted")) {
    return {
      tipo: "partial",
      mensaje: respuesta.Message,
      detalle: [
        detalle,
        "El MID indicó que uno o más campos no fueron persistidos.",
      ].filter(Boolean).join(" "),
      terceroId,
      ...(proveedorId !== undefined ? { proveedorId } : {}),
      ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
      respuesta,
    };
  }

  return {
    tipo: "success",
    mensaje: respuesta.Message,
    detalle: detalle || `El MID confirmó la ${operacion === "registro" ? "creación" : "actualización"}.`,
    terceroId,
    ...(typeof proveedorId === "number" ? { proveedorId } : {}),
    ...(cuentaId !== undefined ? { cuentaBancariaId: cuentaId } : {}),
  };
}

export function resumirErrorContratoMid(
  error: unknown,
  operacion: OperacionContratoMid,
): ResultadoEnvioMid {
  if (error instanceof GestionPersonasMidStatusMismatchError) {
    return resumirDiscrepanciaStatus(
      error.httpStatus,
      error.respuesta,
    );
  }
  if (error instanceof HttpErrorResponse) {
    const statusEnRespuesta = esRegistro(error.error)
      ? error.error["Status"]
      : undefined;
    let respuesta: RespuestaMid | undefined;
    if (
      typeof statusEnRespuesta === "string"
      && statusEnRespuesta !== String(error.status)
    ) {
      try {
        return resumirDiscrepanciaStatus(
          error.status,
          interpretarRespuestaMid(error.error),
        );
      } catch (errorProtocolo) {
        if (!(errorProtocolo instanceof GestionPersonasMidProtocolError)) {
          throw errorProtocolo;
        }
        return {
          tipo: "indeterminate",
          mensaje: "El código HTTP no coincide con el Status del MID.",
          detalle: `HTTP ${error.status}; Status ${statusEnRespuesta}. El envelope no pudo validarse; no se avanzará automáticamente.`,
        };
      }
    }
    if (typeof statusEnRespuesta === "string") {
      try {
        respuesta = interpretarRespuestaMid(error.error);
      } catch (errorProtocolo) {
        if (!(errorProtocolo instanceof GestionPersonasMidProtocolError)) {
          throw errorProtocolo;
        }
      }
    }
    const mensaje = mensajeDeEnvelope(error.error);
    if (error.status === 400 || error.status === 404 || error.status === 409) {
      const resultado: ResultadoEnvioMid = {
        tipo: "rejected",
        mensaje: mensaje ?? "El MID rechazó la operación.",
        detalle: `HTTP ${error.status}. Revise los datos y el identificador de tercero.`,
      };
      return respuesta
        ? conservarEnvelopeErrorMid(resultado, respuesta)
        : resultado;
    }
    if (error.status === 401 || error.status === 403) {
      const resultado: ResultadoEnvioMid = {
        tipo: "error",
        mensaje: mensaje ?? "El MID rechazó la autenticación o autorización.",
        detalle: `HTTP ${error.status}. Verifique la sesión y los permisos.`,
      };
      return respuesta
        ? conservarEnvelopeErrorMid(resultado, respuesta)
        : resultado;
    }
    const resultado: ResultadoEnvioMid = {
      tipo: error.status === 0 || error.status >= 500 ? "indeterminate" : "error",
      mensaje: mensaje ?? `No se pudo confirmar la ${operacion === "registro" ? "creación" : "actualización"}.`,
      detalle: `HTTP ${error.status || "sin respuesta"}. Verifique el estado antes de repetir la operación.`,
    };
    return respuesta
      ? conservarEnvelopeErrorMid(resultado, respuesta)
      : resultado;
  }
  const resultado = resumirErrorMid(error, operacion);
  return resultado;
}

export function resumirErrorMid(
  error: unknown,
  operacion: OperacionMid = "registro",
): ResultadoEnvioMid {
  if (error instanceof GestionPersonasMidCatalogError) {
    return {
      tipo: "error",
      mensaje: "No se pudo resolver el tipo de registro del proveedor.",
      detalle: error.message,
    };
  }
  if (error instanceof GestionPersonasMidConfigurationError) {
    return {
      tipo: "error",
      mensaje: "El cableado con el MID está pendiente de configuración.",
      detalle: error.message,
    };
  }
  if (error instanceof GestionPersonasMidProtocolError) {
    if (operacion === "consulta") {
      return {
        tipo: "error",
        mensaje: "La respuesta de consulta del MID no es válida.",
        detalle: error.message,
      };
    }
    return {
      tipo: "indeterminate",
      mensaje: `No se pudo validar ${nombreOperacion(operacion)}.`,
      detalle: `${error.message} Verifique el estado antes de repetir la solicitud.`,
    };
  }
  if (error instanceof HttpErrorResponse) {
    const mensaje = mensajeDeEnvelope(error.error);
    if (error.status === 0 || error.status >= 500) {
      if (operacion === "consulta") {
        return {
          tipo: "error",
          mensaje: mensaje ?? "No se pudo completar la consulta del MID.",
          detalle: `HTTP ${error.status || "sin respuesta"}. Puede volver a consultar; no se aplican reintentos automáticos.`,
        };
      }
      return {
        tipo: "indeterminate",
        mensaje: mensaje ?? `No se pudo confirmar ${nombreOperacion(operacion)}.`,
        detalle: `HTTP ${error.status || "sin respuesta"}. El MID puede haber aplicado cambios; consulte el estado antes de repetir la solicitud.`,
      };
    }
    if (error.status === 401 || error.status === 403) {
      return {
        tipo: "error",
        mensaje: mensaje ?? "El MID rechazó la autenticación o autorización.",
        detalle: `HTTP ${error.status}. Verifique la sesión y los permisos.`,
      };
    }
    if (error.status === 400 || error.status === 405) {
      return {
        tipo: "rejected",
        mensaje: mensaje ?? "El MID rechazó la solicitud.",
        detalle: `HTTP ${error.status}. Revise el contrato y los datos enviados.`,
      };
    }
    if (error.status === 404 && operacion === "actualizacion") {
      return {
        tipo: "indeterminate",
        mensaje: "El MID devolvió un 404 no definido para PATCH.",
        detalle:
          "El contrato no permite inferir si el upsert materializó datos. Consulte el proveedor antes de repetir la actualización.",
      };
    }
    if (error.status === 404 && operacion === "consulta") {
      return {
        tipo: "rejected",
        mensaje: mensaje ?? "No existe un proveedor con ese identificador.",
        detalle: "Verifique el Id del proveedor e intente nuevamente.",
      };
    }
    return {
      tipo: "error",
      mensaje: mensaje ?? `No se pudo completar ${nombreOperacion(operacion)} en el MID.`,
      detalle: `HTTP ${error.status || "sin respuesta"}.`,
    };
  }
  return {
    tipo: "error",
    mensaje: `No se pudo completar ${nombreOperacion(operacion)} en el MID.`,
    detalle: error instanceof Error ? error.message : "Error no identificado.",
  };
}

@Injectable({ providedIn: "root" })
export class GestionPersonasMidService {
  constructor(private readonly http: HttpClient) {}

  registrarDatosBasicosNatural(
    payload: DatosBasicosNaturalMidRequest,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .post<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/natural`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  actualizarDatosBasicosNatural(
    terceroId: number,
    payload: DatosBasicosNaturalMidUpdateRequest,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .put<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/natural/${this.validarTerceroId(terceroId)}`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  registrarDatosBasicosJuridica(
    payload: DatosBasicosJuridicaMidRequest,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .post<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/juridica`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  actualizarDatosBasicosJuridica(
    terceroId: number,
    payload: DatosBasicosJuridicaMidUpdateRequest,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .put<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/juridica/${this.validarTerceroId(terceroId)}`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  registrarCuentaBancaria(
    payload: CuentaBancariaMidRequest,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .post<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/cuenta-bancaria`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  actualizarCuentaBancaria(
    terceroId: number,
    payload: CuentaBancariaMidRequest,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .put<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/cuenta-bancaria/${this.validarTerceroId(terceroId)}`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  registrarCaracterizacionNatural(
    payload: RegistroCaracterizacionNaturalMid,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .post<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/natural/caracterizacion`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  actualizarCaracterizacionNatural(
    terceroId: number,
    payload: RegistroCaracterizacionNaturalMid,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .put<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/natural/caracterizacion/${this.validarTerceroId(terceroId)}`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  actualizarCaracterizacionNaturalPorProveedor(
    proveedorId: number,
    payload: RegistroCaracterizacionNaturalMid,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .put<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/natural/caracterizacion/proveedor/${this.validarIdPositivo(proveedorId, "ProveedorId")}`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  registrarCaracterizacionJuridica(
    payload: RegistroCaracterizacionJuridicaMid,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .post<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/juridica/caracterizacion`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  actualizarCaracterizacionJuridica(
    terceroId: number,
    payload: RegistroCaracterizacionJuridicaMid,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .put<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/juridica/caracterizacion/${this.validarTerceroId(terceroId)}`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  actualizarCaracterizacionJuridicaPorProveedor(
    proveedorId: number,
    payload: RegistroCaracterizacionJuridicaMid,
  ): Observable<RespuestaMid> {
    return defer(() => this.http
      .put<unknown>(
        `${this.urlBaseConfigurada()}/proveedores/juridica/caracterizacion/proveedor/${this.validarIdPositivo(proveedorId, "ProveedorId")}`,
        payload,
        { observe: "response" as const },
      )
      .pipe(map(interpretarRespuestaHttpMid)));
  }

  consultarPorDocumento(
    tipoDocumentoId: number,
    numero: string,
  ): Observable<RespuestaMid> {
    return defer(() => {
      const tipo = this.validarIdPositivo(tipoDocumentoId, "TipoDocumentoId");
      const documento = numero.trim();
      if (!documento) {
        throw new GestionPersonasMidProtocolError(
          "El número de documento es obligatorio.",
        );
      }
      return this.http
        .post<unknown>(
          `${this.urlBaseConfigurada()}/proveedores/consulta`,
          {
            TipoDocumentoId: tipo,
            Numero: documento,
            Fields: [
              "TerceroId",
              "TipoProveedor",
              "Proveedor",
              "DatosBasicos",
              "DatosIdentificacion",
              "ProveedorNatural",
              "ProveedorJuridico",
              "Representacion",
              "Representante",
              "InfoComplementariaTercero",
              "PerfilProveedor",
              "Contacto",
              "ContactoPago",
              "ActividadEconomicaProveedor",
              "DescripcionPortafolio",
              "Consentimiento",
              "Avance",
            ],
          },
          { observe: "response" as const },
        )
        .pipe(map(interpretarRespuestaHttpMid));
    });
  }

  consultarPorTercero(terceroId: number): Observable<RespuestaMid> {
    return defer(() => {
      const request: ConsultaProveedorTerceroMidRequest = {
        TerceroId: this.validarTerceroId(terceroId),
        Fields: [
          "Proveedor",
          "TipoProveedor",
          "CuentaBancaria",
          "DatosBasicos",
          "DatosIdentificacion",
          "ProveedorNatural",
          "ProveedorJuridico",
          "Representacion",
          "Representante",
          "InfoComplementariaTercero",
          "PerfilProveedor",
          "Contacto",
          "ContactoPago",
          "ActividadEconomicaProveedor",
          "DescripcionPortafolio",
          "Consentimiento",
          "Avance",
        ],
      };
      return this.http
        .post<unknown>(
          `${this.urlBaseConfigurada()}/proveedores/consulta`,
          request,
          { observe: "response" as const },
        )
        .pipe(map(interpretarRespuestaHttpMid));
    });
  }

  consultarProveedor(id: number): Observable<RespuestaMid> {
    return defer(() => {
      if (!Number.isSafeInteger(id) || id <= 0) {
        throw new GestionPersonasMidProtocolError(
          "El Id del proveedor debe ser un entero positivo seguro.",
        );
      }
      const baseUrl = this.urlBaseConfigurada();
      const request: ConsultaProveedorMidRequest = {
        id,
        fields: [
          "Id",
          "TerceroId",
          "TipoProveedor",
          "DescripcionPortafolio",
          "Tercero.Id",
          "Tercero.NombreCompleto",
          "Tercero.PrimerNombre",
          "Tercero.SegundoNombre",
          "Tercero.PrimerApellido",
          "Tercero.SegundoApellido",
          "Tercero.FechaNacimiento",
          "Tercero.DatosIdentificacion.Numero",
          "Tercero.DatosIdentificacion.TipoDocumentoId",
          "Tercero.DatosIdentificacion.DigitoVerficacion",
          "Tercero.DatosIdentificacion.CiudadExpedicion",
          "Tercero.DatosIdentificacion.FechaExpedicion",
          "ProveedorNatural.Id",
          "ProveedorNatural.PaisNacimientoId",
          "ProveedorNatural.MedicinaPrepagada",
          "ProveedorNatural.Pensionado",
          "ProveedorNatural.ResponsableIva",
          "ProveedorNatural.ResideColombia",
          "ProveedorNatural.PensionVoluntaria",
          "ProveedorNatural.ExperienciaLaboral",
          "ProveedorNatural.ExperienciaProfesional",
          "ProveedorJuridico.Id",
          "ProveedorJuridico.ProcedenciaEmpresaId",
          "ProveedorJuridico.RegimenContributivo",
          "ProveedorJuridico.ExclusividadProducto",
          "ProveedorJuridico.Pyme",
          "ProveedorJuridico.RegistroMercantil",
          "ProveedorJuridico.SujetoRetencion",
          "ProveedorJuridico.AgenteRetenedor",
          "ProveedorJuridico.ResponsableIca",
          "ProveedorJuridico.ResponsableIva",
          "CuentaBancaria.Id",
          "CuentaBancaria.EntidadBancariaId",
          "CuentaBancaria.TipoCuentaId",
          "CuentaBancaria.NumeroCuenta",
          "CuentaBancaria.ContactoId",
          "CuentaBancaria.MontoCapitalAutorizado",
          "ActividadEconomicaProveedor.ActividadEconomicaId",
          "Contacto.Id",
          "Contacto.NombreContacto",
          "Contacto.ValorEspecifico",
          "Contacto.TipoCanalContactoId",
          "Contacto.Proposito",
          "Contacto.Extension",
          "Documento.TipoDocumentoId",
          "Documento.Enlace",
        ],
      };
      return this.http
        .post<unknown>(`${baseUrl}/proveedor/consulta`, request)
        .pipe(map(interpretarRespuestaMid));
    });
  }

  actualizarPersonaNatural(
    payload: ActualizarProveedorNaturalMidPayload,
  ): Observable<RespuestaMid> {
    return defer(() => {
      const baseUrl = this.urlBaseConfigurada();
      return this.http
        .patch<unknown>(`${baseUrl}/proveedor`, payload)
        .pipe(map(interpretarRespuestaMid));
    });
  }

  actualizarPersonaJuridica(
    payload: ActualizarProveedorJuridicoMidPayload,
  ): Observable<RespuestaMid> {
    return defer(() => {
      const baseUrl = this.urlBaseConfigurada();
      return this.http
        .patch<unknown>(`${baseUrl}/proveedor`, payload)
        .pipe(map(interpretarRespuestaMid));
    });
  }

  registrarPersonaNatural(
    payload: NuevoProveedorNaturalMidPayload,
  ): Observable<RespuestaMid> {
    return defer(() => {
      const baseUrl = this.urlBaseConfigurada();
      return this.resolverTipoProveedorId("P_NATURAL").pipe(
        switchMap((tipoProveedor) => {
          const request: ProveedorNaturalMidRequest = {
            ...payload,
            TipoProveedor: tipoProveedor,
          };
          return this.http.post<unknown>(`${baseUrl}/proveedor`, request);
        }),
        map(interpretarRespuestaMid),
      );
    });
  }

  registrarPersonaJuridica(
    payload: NuevoProveedorJuridicoMidPayload,
  ): Observable<RespuestaMid> {
    return defer(() => {
      const baseUrl = this.urlBaseConfigurada();
      return this.resolverTipoProveedorId("P_JURIDICA").pipe(
        switchMap((tipoProveedor) => {
          const request: ProveedorJuridicoMidRequest = {
            ...payload,
            TipoProveedor: tipoProveedor,
          };
          return this.http.post<unknown>(`${baseUrl}/proveedor`, request);
        }),
        map(interpretarRespuestaMid),
      );
    });
  }

  private urlBaseConfigurada(): string {
    const baseUrl = environment.GESTION_PERSONAS_MID_SERVICE.trim();
    const esHttpLocal =
      !environment.production
      && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(baseUrl);
    if (
      baseUrl === "PENDIENTE_CONFIGURAR"
      || (!/^https:\/\//i.test(baseUrl) && !esHttpLocal)
    ) {
      throw new GestionPersonasMidConfigurationError(
        "GESTION_PERSONAS_MID_SERVICE debe configurarse con la URL confirmada del MID, incluyendo su contexto y /v1.",
      );
    }
    return baseUrl.replace(/\/+$/, "");
  }

  private validarTerceroId(terceroId: number): number {
    return this.validarIdPositivo(terceroId, "TerceroId");
  }

  private validarIdPositivo(id: number, campo: string): number {
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new GestionPersonasMidProtocolError(
        `${campo} debe ser un entero positivo seguro.`,
      );
    }
    return id;
  }

  private resolverTipoProveedorId(
    codigo: "P_NATURAL" | "P_JURIDICA",
  ): Observable<number> {
    const url = `${environment.TERCEROS_SERVICE.replace(/\/+$/, "")}/tipo_contribuyente`;
    const params = new HttpParams()
      .set("query", `CodigoAbreviacion:${codigo},Activo:true`)
      .set("limit", "2");

    return this.http.get<unknown>(url, { params }).pipe(
      map((respuesta) => {
        if (!Array.isArray(respuesta)) {
          throw new GestionPersonasMidCatalogError(
            "La consulta de tipo_contribuyente no devolvió un arreglo.",
          );
        }
        const coincidencias = respuesta
          .filter(esRegistro)
          .filter(
            (registro) =>
              registro["Activo"] === true
              && registro["CodigoAbreviacion"] === codigo,
          );
        if (coincidencias.length !== 1) {
          throw new GestionPersonasMidCatalogError(
            `Se esperaba un único tipo_contribuyente activo con código ${codigo}; se encontraron ${coincidencias.length}.`,
          );
        }
        const id = coincidencias[0]["Id"];
        if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
          throw new GestionPersonasMidCatalogError(
            `El tipo_contribuyente ${codigo} no contiene un Id entero positivo.`,
          );
        }
        return id;
      }),
      catchError((error: unknown) => {
        if (error instanceof GestionPersonasMidCatalogError) {
          return throwError(() => error);
        }
        const detalle = error instanceof HttpErrorResponse
          ? `HTTP ${error.status || "sin respuesta"} al consultar Terceros CRUD.`
          : error instanceof Error
            ? error.message
            : "Error no identificado al consultar Terceros CRUD.";
        return throwError(
          () =>
            new GestionPersonasMidCatalogError(
              `No se pudo resolver ${codigo} desde /tipo_contribuyente. ${detalle}`,
            ),
        );
      }),
    );
  }
}
