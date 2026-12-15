import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import {
  catchError,
  defer,
  map,
  Observable,
  switchMap,
  throwError,
} from "rxjs";
import { environment } from "src/environments/environment";
import {
  DocumentoProveedorCrud,
  ReferenciaDocumentoInput,
  ReferenciaGuardada,
} from "./documento-proveedor.models";

/**
 * Referencias documentales contra `gestion_proveedores_crud`.
 *
 * La tabla `documento` identifica cada soporte con
 * `ProveedorId + TipoDocumentoId`, donde `TipoDocumentoId` es el id de
 * `parametros.parametro` (RUT, RUP o DECLARACION_RENTA). No se usa el id 207
 * del gestor documental: ese solo define la ruta de Nuxeo al subir el archivo.
 */
@Injectable({
  providedIn: "root",
})
export class DocumentoProveedorService {
  constructor(private readonly http: HttpClient) {}

  guardar(input: ReferenciaDocumentoInput): Observable<ReferenciaGuardada> {
    this.validarProveedor(input.proveedorId);
    this.validarTipoDocumento(input.tipoDocumentoId);
    const payload = this.crearPayload(input);

    return defer(() =>
      this.http.post<unknown>(this.url("documento/"), payload),
    ).pipe(map((response) => this.normalizarGuardado(response, input.enlace)));
  }

  actualizar(
    documentoId: string | number,
    input: ReferenciaDocumentoInput,
  ): Observable<ReferenciaGuardada> {
    this.validarProveedor(input.proveedorId);
    this.validarTipoDocumento(input.tipoDocumentoId);
    const payload = {
      ...this.crearPayload(input),
      Id: Number(documentoId),
    };

    return defer(() =>
      this.http.put<unknown>(this.url(`documento/${documentoId}`), payload),
    ).pipe(map((response) => this.normalizarGuardado(response, input.enlace)));
  }

  /**
   * Crea o reactiva la fila del soporte.
   *
   * Primero busca la fila existente sin filtrar por `activo`, de modo que un
   * documento quitado pueda reactivarse con PUT. Si el POST choca por
   * concurrencia, vuelve a consultar y actualiza.
   */
  guardarOActualizar(
    input: ReferenciaDocumentoInput,
  ): Observable<ReferenciaGuardada> {
    return this.buscarPorTipoDocumento(
      input.proveedorId,
      input.tipoDocumentoId,
    ).pipe(
      switchMap((documentos) => {
        const existente = this.seleccionarDocumento(documentos);
        return existente
          ? this.actualizar(existente.Id, {
            ...input,
            usuarioCreacionId:
              existente.UsuarioCreacionId !== undefined
                ? existente.UsuarioCreacionId
                : input.usuarioCreacionId,
          })
          : this.guardar(input);
      }),
      catchError((error) => {
        if (!this.esConflicto(error)) {
          return throwError(() => error);
        }
        return this.buscarPorTipoDocumento(
          input.proveedorId,
          input.tipoDocumentoId,
        ).pipe(
          switchMap((documentos) => {
            const existente = this.seleccionarDocumento(documentos);
            return existente
              ? this.actualizar(existente.Id, {
                ...input,
                usuarioCreacionId:
                  existente.UsuarioCreacionId !== undefined
                    ? existente.UsuarioCreacionId
                    : input.usuarioCreacionId,
              })
              : throwError(() => error);
          }),
        );
      }),
    );
  }

  consultar(
    proveedorId: number,
    tipoDocumentoId?: number,
  ): Observable<DocumentoProveedorCrud[]> {
    this.validarProveedor(proveedorId);
    if (tipoDocumentoId !== undefined) {
      this.validarTipoDocumento(tipoDocumentoId);
    }
    const partes = [
      `proveedor_id:${proveedorId}`,
      tipoDocumentoId !== undefined
        ? `tipo_documento_id:${tipoDocumentoId}`
        : null,
      "activo:true",
    ].filter((parte): parte is string => !!parte);

    /*
     * Se ordena ascendente por Id para que, si existieran duplicados
     * históricos del mismo tipo, el último documento asignado al control sea
     * el más reciente.
     */
    return this.consultarQuery(partes.join(",")).pipe(
      map((documentos) => [...documentos].sort((a, b) => a.Id - b.Id)),
    );
  }

  /** Busca el soporte incluyendo filas inactivas, para poder reactivarlas. */
  buscarPorTipoDocumento(
    proveedorId: number,
    tipoDocumentoId: number,
  ): Observable<DocumentoProveedorCrud[]> {
    this.validarProveedor(proveedorId);
    this.validarTipoDocumento(tipoDocumentoId);
    const query = [
      `proveedor_id:${proveedorId}`,
      `tipo_documento_id:${tipoDocumentoId}`,
    ].join(",");

    return this.consultarQuery(query).pipe(
      map((documentos) =>
        [...documentos].sort((a, b) => {
          if (a.Activo !== b.Activo) {
            return a.Activo ? -1 : 1;
          }
          return b.Id - a.Id;
        }),
      ),
    );
  }

  desactivar(documentoId: string | number): Observable<unknown> {
    return defer(() =>
      this.http.delete<unknown>(this.url(`documento/${documentoId}`)),
    );
  }

  private consultarQuery(query: string): Observable<DocumentoProveedorCrud[]> {
    const encoded = encodeURIComponent(query);
    return defer(() =>
      this.http.get<unknown>(this.url(`documento?query=${encoded}&limit=100`)),
    ).pipe(
      map((response) => {
        const datos = (response as { Data?: unknown } | null)?.Data;
        return Array.isArray(datos) ? (datos as DocumentoProveedorCrud[]) : [];
      }),
    );
  }

  private seleccionarDocumento(
    documentos: DocumentoProveedorCrud[],
  ): DocumentoProveedorCrud | undefined {
    return documentos.find((documento) => documento.Activo) ?? documentos[0];
  }

  private crearPayload(input: ReferenciaDocumentoInput): Record<string, unknown> {
    return {
      TipoDocumentoId: input.tipoDocumentoId,
      Enlace: input.enlace,
      ProveedorId: { Id: input.proveedorId },
      UsuarioCreacionId: input.usuarioCreacionId,
      UsuarioModificacionId: input.usuarioModificacionId,
      Activo: true,
    };
  }

  private normalizarGuardado(
    response: unknown,
    enlace: string,
  ): ReferenciaGuardada {
    const datos =
      ((response as { Data?: unknown } | null)?.Data ?? response) as
        | Record<string, unknown>
        | null;
    const id = datos?.["Id"] ?? datos?.["_id"] ?? datos?.["id"];

    if (id === undefined || id === null) {
      throw new Error(
        "El servicio no devolvió el Id del documento guardado.",
      );
    }

    return {
      id: id as string | number,
      enlace,
    };
  }

  private esConflicto(error: unknown): boolean {
    const status = (error as { status?: number } | null)?.status;
    return status === 409;
  }

  private validarProveedor(proveedorId: number): void {
    if (!Number.isSafeInteger(proveedorId) || proveedorId <= 0) {
      throw new Error("El ProveedorId debe ser un entero positivo.");
    }
  }

  private validarTipoDocumento(tipoDocumentoId: number): void {
    if (!Number.isSafeInteger(tipoDocumentoId) || tipoDocumentoId <= 0) {
      throw new Error(
        "El TipoDocumentoId debe ser el id de parametros_crud del soporte.",
      );
    }
  }

  private url(endpoint: string): string {
    const base = environment.GESTION_PROVEEDORES_SERVICE.trim().replace(/\/+$/, "");
    const esHttpLocal =
      !environment.production
      && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(base);
    if (
      base === "PENDIENTE_CONFIGURAR"
      || (!/^https:\/\//i.test(base) && !esHttpLocal)
    ) {
      throw new Error(
        "GESTION_PROVEEDORES_SERVICE debe configurarse con la URL base confirmada del CRUD de proveedores.",
      );
    }
    return `${base}/${endpoint.replace(/^\/+/, "")}`;
  }
}
