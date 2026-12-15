import { Injectable, signal } from "@angular/core";
import { firstValueFrom } from "rxjs";
import {
  ArchivoNuxeo,
  ContextoDocumentosRegistro,
  DocumentoProveedorCrud,
  ReferenciaDocumentoInput,
  ResultadoPersistenciaDocumentos,
} from "src/app/core/services/documento-proveedor.models";
import { DocumentoProveedorService } from "src/app/core/services/documento-proveedor.service";
import { NuxeoService } from "src/app/core/services/nuxeo.service";
import { UserService } from "src/app/core/services/user.service";
import { environment } from "src/environments/environment";
import {
  controlDeTipoDocumento,
  tipoDocumentoDeControl,
} from "./documentos-soportes.const";
import { TipoDocumentoProveedorService } from "./tipo-documento-proveedor.service";

export type EstadoCargaDocumento = "subiendo" | "cargado" | "error";

export interface DocumentoRegistro {
  control: string;
  nombre: string;
  tamano: number;
  /**
   * Id de `parametros.parametro` (RUT, RUP o DECLARACION_RENTA). Es el valor
   * que se persiste en `proveedores.documento.tipo_documento_id`.
   */
  tipoDocumentoId: number;
  descripcion: string;
  archivo?: File;
  base64?: string;
  enlace?: string;
  documentoId?: string | number;
  usuarioCreacionId?: number | null;
  estado: EstadoCargaDocumento;
  error?: string;
}

/**
 * Estado de los documentos de un formulario de registro.
 *
 * Se provee por componente padre (persona natural / jurídica) para que el
 * estado viva mientras se diligencia el asistente y el paso 3 pueda subir,
 * previsualizar y reintentar sin acoplarse al componente padre.
 *
 * El archivo se sube a `gestor_documental_mid`; la referencia se guarda en
 * `gestion_proveedores_crud.documento` en cuanto se conoce el ProveedorId. Si
 * todavía no existe, se persiste al continuar del paso 3 o al finalizar.
 */
@Injectable()
export class DocumentosRegistroService {
  private readonly documentosState = signal<Record<string, DocumentoRegistro>>(
    {},
  );
  private readonly cargandoExistentesState = signal(false);
  private readonly errorCargandoExistentesState = signal<string | null>(null);
  private readonly solicitudes = new Map<string, number>();
  private contexto: ContextoDocumentosRegistro | null = null;
  private proveedorCargado?: number;
  private usuarioActualId?: number | null;

  readonly documentos = this.documentosState.asReadonly();

  constructor(
    private readonly nuxeoService: NuxeoService,
    private readonly documentoProveedorService: DocumentoProveedorService,
    private readonly userService: UserService,
    private readonly tipoDocumentoService: TipoDocumentoProveedorService,
  ) {}

  /**
   * Actualiza el contexto de referencia. Si cambia la clave de negocio o el
   * tipo de registro, descarta el estado local porque las referencias
   * anteriores pertenecen a otra entidad.
   *
   * Devuelve `true` cuando se descartó el estado; el formulario debe limpiar
   * también sus controles de archivo para no mostrar documentos viejos.
   */
  configurar(contexto: ContextoDocumentosRegistro): boolean {
    const anterior = this.contexto;
    const cambioReferencia =
      !!anterior
      && (anterior.claveRegistro !== contexto.claveRegistro
        || anterior.tipoRegistro !== contexto.tipoRegistro);
    const cambioProveedor =
      anterior?.proveedorId !== undefined
      && contexto.proveedorId !== undefined
      && anterior.proveedorId !== contexto.proveedorId;

    this.contexto = {
      ...anterior,
      ...contexto,
      proveedorId: cambioReferencia
        ? contexto.proveedorId
        : contexto.proveedorId ?? anterior?.proveedorId,
    };

    if (cambioReferencia || cambioProveedor) {
      this.limpiarTodo();
      return true;
    }

    return false;
  }

  /** Actualiza el ProveedorId sin reiniciar el estado de los documentos. */
  configurarProveedor(proveedorId?: number): void {
    if (this.contexto) {
      if (this.contexto.proveedorId !== proveedorId) {
        this.proveedorCargado = undefined;
      }
      this.contexto = { ...this.contexto, proveedorId };
    }
  }

  estaCargandoExistentes(): boolean {
    return this.cargandoExistentesState();
  }

  errorCargaExistentes(): string | null {
    return this.errorCargandoExistentesState();
  }

  documento(control: string): DocumentoRegistro | null {
    return this.documentosState()[control] ?? null;
  }

  nombre(control: string): string | null {
    return this.documento(control)?.nombre ?? null;
  }

  tamano(control: string): number | null {
    return this.documento(control)?.tamano ?? null;
  }

  tieneDocumento(control: string): boolean {
    const documento = this.documento(control);
    return !!documento && documento.estado !== "error";
  }

  estaSubiendo(control: string): boolean {
    return this.documento(control)?.estado === "subiendo";
  }

  tieneError(control: string): boolean {
    return this.documento(control)?.estado === "error";
  }

  error(control: string): string | null {
    return this.documento(control)?.error ?? null;
  }

  hayPendientes(): boolean {
    return Object.values(this.documentosState()).some(
      (documento) =>
        documento.estado === "subiendo" || documento.estado === "error",
    );
  }

  documentosConError(): DocumentoRegistro[] {
    return Object.values(this.documentosState()).filter(
      (documento) => documento.estado === "error",
    );
  }

  /** Sube el archivo al gestor y, si hay ProveedorId, guarda la referencia. */
  async subir(
    control: string,
    archivo: File,
    descripcion: string,
  ): Promise<void> {
    const contexto = this.contexto;
    const tipos = await this.tipoDocumentoService.resolver();
    const tipoDocumentoId = tipoDocumentoDeControl(control, tipos);

    if (tipoDocumentoId === null) {
      this.actualizar(control, {
        control,
        nombre: archivo.name,
        tamano: archivo.size,
        tipoDocumentoId: 0,
        descripcion,
        archivo,
        estado: "error",
        error: "No hay un tipo de documento configurado para este soporte.",
      });
      return;
    }

    if (!contexto) {
      this.actualizar(control, {
        control,
        nombre: archivo.name,
        tamano: archivo.size,
        tipoDocumentoId,
        descripcion,
        archivo,
        estado: "error",
        error: "No se configuró el contexto del registro documental.",
      });
      return;
    }

    const previo = this.documento(control);
    const token = this.siguienteSolicitud(control);

    this.actualizar(control, {
      control,
      nombre: archivo.name,
      tamano: archivo.size,
      tipoDocumentoId,
      descripcion,
      archivo,
      base64: undefined,
      estado: "subiendo",
      error: undefined,
      documentoId: previo?.documentoId,
      enlace: undefined,
    });

    let archivoNuxeo: ArchivoNuxeo | null = null;

    try {
      const respuesta = await firstValueFrom(
        this.nuxeoService.guardarArchivos([
          {
            IdTipoDocumento: environment.TIPO_DOCUMENTO.PROVEEDORES,
            nombre: archivo.name,
            descripcion,
            file: archivo,
            metadatos: {
              control,
              nombre_original: archivo.name,
              tamano: archivo.size,
              tipo_registro: contexto.tipoRegistro,
              tipo_documento_proveedor_id: tipoDocumentoId,
              numero_identificacion:
                contexto.numeroDocumentoIdentificacion
                ?? contexto.claveRegistro,
              ...(contexto.proveedorId !== undefined
                ? { proveedor_id: contexto.proveedorId }
                : {}),
            },
          },
        ]),
      );

      archivoNuxeo = respuesta[0] ?? null;
      if (!archivoNuxeo?.Enlace) {
        throw new Error(
          "El gestor documental no devolvió el enlace del archivo cargado.",
        );
      }

      let documentoId = previo?.documentoId;

      if (contexto.proveedorId !== undefined) {
        documentoId = await this.guardarReferencia(
          archivoNuxeo.Enlace,
          tipoDocumentoId,
          previo?.documentoId,
          previo?.usuarioCreacionId,
        );
      }

      if (!this.esSolicitudVigente(control, token)) {
        return;
      }

      this.actualizar(control, {
        estado: "cargado",
        enlace: archivoNuxeo.Enlace,
        documentoId,
        error: undefined,
      });
    } catch (error) {
      if (!this.esSolicitudVigente(control, token)) {
        return;
      }

      this.actualizar(control, {
        estado: "error",
        enlace: archivoNuxeo?.Enlace,
        error: archivoNuxeo?.Enlace
          ? this.mensajeErrorReferencia()
          : this.mensajeError(error),
      });
    }
  }

  /**
   * Reintenta la parte que falló. Si el archivo ya está en Nuxeo, solo repite
   * el guardado de la referencia; si no, vuelve a subir el binario.
   */
  async reintentar(control: string): Promise<void> {
    const documento = this.documento(control);
    if (!documento?.archivo) {
      return;
    }

    if (documento.enlace) {
      if (this.contexto?.proveedorId === undefined) {
        // El binario ya está en Nuxeo; la referencia se guardará al finalizar.
        this.actualizar(control, { estado: "cargado", error: undefined });
        return;
      }

      const token = this.siguienteSolicitud(control);
      this.actualizar(control, { estado: "subiendo", error: undefined });

      try {
        const documentoId = await this.guardarReferencia(
          documento.enlace,
          documento.tipoDocumentoId,
          documento.documentoId,
          documento.usuarioCreacionId,
        );

        if (!this.esSolicitudVigente(control, token)) {
          return;
        }

        this.actualizar(control, {
          estado: "cargado",
          documentoId,
          error: undefined,
        });
      } catch {
        if (!this.esSolicitudVigente(control, token)) {
          return;
        }
        this.actualizar(control, {
          estado: "error",
          error: this.mensajeErrorReferencia(),
        });
      }
      return;
    }

    await this.subir(control, documento.archivo, documento.descripcion);
  }

  /** Devuelve el base64 del documento para el visor (Nuxeo o archivo local). */
  async obtenerBase64(control: string): Promise<string | null> {
    const documento = this.documento(control);
    if (!documento) {
      return null;
    }

    if (documento.base64) {
      return documento.base64;
    }

    let base64 = "";

    /*
     * El `File` sigue en memoria mientras se diligencia el asistente. Leerlo
     * evita volver a descargar el PDF (como base64 dentro de un JSON) desde
     * Nuxeo, que es la operación más costosa del visor.
     */
    if (documento.archivo) {
      try {
        base64 = await this.nuxeoService.fileABase64(documento.archivo);
      } catch (error) {
        console.error("No se pudo leer el archivo local del documento:", error);
      }
    }

    if (!base64 && documento.enlace) {
      base64 = await this.nuxeoService.obtenerPorUUID(documento.enlace);
      if (!base64) {
        throw new Error(
          "No se pudo recuperar el documento desde el gestor documental.",
        );
      }
    }

    if (base64) {
      this.actualizar(control, { base64 });
    }

    return base64 || null;
  }

  obtenerArchivo(control: string): File | null {
    return this.documento(control)?.archivo ?? null;
  }

  /** Persiste los documentos pendientes en `gestion_proveedores_crud`. */
  async persistir(
    proveedorId?: number,
  ): Promise<ResultadoPersistenciaDocumentos> {
    if (proveedorId !== undefined) {
      this.configurarProveedor(proveedorId);
    }

    if (!this.contexto) {
      return {
        total: 0,
        guardados: 0,
        errores: ["No hay contexto documental configurado."],
        idsPorControl: {},
      };
    }

    const proveedor = this.contexto.proveedorId;
    /*
     * Solo se persisten los documentos nuevos, los que quedaron sin
     * ProveedorId y los que fallaron. Los documentos ya cargados y sin cambios
     * no se vuelven a actualizar para no alterar su auditoría.
     */
    const pendientes = Object.values(this.documentosState()).filter(
      (documento) =>
        !!documento.enlace
        && documento.estado !== "subiendo"
        && (documento.documentoId === undefined
          || documento.estado === "error"),
    );

    if (proveedor === undefined) {
      return {
        total: pendientes.length,
        guardados: 0,
        errores: [
          "No se recibió el Id del proveedor; los documentos quedaron pendientes de asociar.",
        ],
        idsPorControl: {},
      };
    }

    if (pendientes.length === 0) {
      return { total: 0, guardados: 0, errores: [], idsPorControl: {} };
    }

    const usuarioId = await this.obtenerUsuarioActual();
    const resultados = await Promise.all(
      pendientes.map(async (documento) => {
        try {
          if (
            !Number.isSafeInteger(documento.tipoDocumentoId)
            || documento.tipoDocumentoId <= 0
          ) {
            throw new Error(
              "No hay un tipo de documento de proveedores configurado para este soporte.",
            );
          }

          const input: ReferenciaDocumentoInput = {
            proveedorId: proveedor,
            tipoDocumentoId: documento.tipoDocumentoId,
            enlace: documento.enlace as string,
            usuarioCreacionId:
              documento.usuarioCreacionId !== undefined
                ? documento.usuarioCreacionId
                : usuarioId,
            usuarioModificacionId: usuarioId,
          };
          const referencia = documento.documentoId
            ? await firstValueFrom(
              this.documentoProveedorService.actualizar(
                documento.documentoId,
                input,
              ),
            )
            : await firstValueFrom(
              this.documentoProveedorService.guardarOActualizar(input),
            );

          return {
            ok: true as const,
            control: documento.control,
            id: referencia.id,
          };
        } catch (error) {
          return {
            ok: false as const,
            control: documento.control,
            mensaje: this.mensajeErrorPersistencia(error),
          };
        }
      }),
    );

    const errores: string[] = [];
    const idsPorControl: Record<string, string | number> = {};
    let guardados = 0;

    for (const resultado of resultados) {
      if (resultado.ok) {
        guardados += 1;
        idsPorControl[resultado.control] = resultado.id;
        this.actualizar(resultado.control, {
          documentoId: resultado.id,
          estado: "cargado",
          error: undefined,
        });
      } else {
        errores.push(`${resultado.control}: ${resultado.mensaje}`);
      }
    }

    return {
      total: pendientes.length,
      guardados,
      errores,
      idsPorControl,
    };
  }

  quitar(control: string): void {
    const documento = this.documento(control);
    this.solicitudes.delete(control);
    this.documentosState.update((documentos) => {
      const copia = { ...documentos };
      delete copia[control];
      return copia;
    });

    if (documento?.documentoId !== undefined) {
      void firstValueFrom(
        this.documentoProveedorService.desactivar(documento.documentoId),
      ).catch((error) => {
        console.error(
          "No se pudo eliminar la referencia documental:",
          error,
        );
      });
    }
  }

  limpiarTodo(): void {
    this.solicitudes.clear();
    this.documentosState.set({});
    this.proveedorCargado = undefined;
    this.cargandoExistentesState.set(false);
    this.errorCargandoExistentesState.set(null);
  }

  /**
   * Carga las referencias activas del proveedor y reconstruye el estado del
   * paso 3. Se ejecuta una vez por proveedor.
   */
  async cargarExistentes(proveedorId?: number): Promise<void> {
    const proveedor = proveedorId ?? this.contexto?.proveedorId;
    if (proveedor === undefined) {
      return;
    }
    if (this.proveedorCargado === proveedor) {
      return;
    }

    this.cargandoExistentesState.set(true);
    this.errorCargandoExistentesState.set(null);

    try {
      const documentos = await firstValueFrom(
        this.documentoProveedorService.consultar(proveedor),
      );
      const tipos = await this.tipoDocumentoService.resolver();
      const actuales = { ...this.documentosState() };
      const tipoRegistro = this.contexto?.tipoRegistro ?? "P_NATURAL";

      for (const documento of documentos) {
        const control = controlDeTipoDocumento(
          documento.TipoDocumentoId,
          tipoRegistro,
          tipos,
        );
        if (!control) {
          continue;
        }

        const enCurso = actuales[control];
        if (enCurso?.estado === "subiendo") {
          continue;
        }

        actuales[control] = this.desdeReferencia(documento, control);
      }

      this.documentosState.set(actuales);
      this.proveedorCargado = proveedor;
    } catch (error) {
      console.error("No se pudieron cargar los documentos existentes:", error);
      this.errorCargandoExistentesState.set(
        "No se pudieron cargar los documentos guardados del proveedor. Puedes volver a cargarlos manualmente.",
      );
    } finally {
      this.cargandoExistentesState.set(false);
    }
  }

  private desdeReferencia(
    documento: DocumentoProveedorCrud,
    control: string,
  ): DocumentoRegistro {
    return {
      control,
      nombre: this.nombrePorDefecto(control),
      tamano: 0,
      tipoDocumentoId: documento.TipoDocumentoId,
      descripcion: this.descripcionPorDefecto(control),
      enlace: documento.Enlace,
      documentoId: documento.Id,
      usuarioCreacionId: documento.UsuarioCreacionId,
      estado: "cargado",
      error: undefined,
    };
  }

  private async guardarReferencia(
    enlace: string,
    tipoDocumentoId: number,
    documentoId?: string | number,
    usuarioCreacionId?: number | null,
  ): Promise<string | number | undefined> {
    const proveedor = this.contexto?.proveedorId;
    if (proveedor === undefined) {
      return documentoId;
    }

    const usuarioId = await this.obtenerUsuarioActual();
    const input: ReferenciaDocumentoInput = {
      proveedorId: proveedor,
      tipoDocumentoId,
      enlace,
      usuarioCreacionId:
        usuarioCreacionId !== undefined ? usuarioCreacionId : usuarioId,
      usuarioModificacionId: usuarioId,
    };

    const referencia = documentoId
      ? await firstValueFrom(
        this.documentoProveedorService.actualizar(documentoId, input),
      )
      : await firstValueFrom(
        this.documentoProveedorService.guardarOActualizar(input),
      );

    return referencia.id;
  }

  private async obtenerUsuarioActual(): Promise<number | null> {
    if (this.usuarioActualId !== undefined) {
      return this.usuarioActualId;
    }
    try {
      this.usuarioActualId = await this.userService.getPersonaId();
    } catch {
      this.usuarioActualId = null;
    }
    return this.usuarioActualId;
  }

  /** Nombre visible cuando el CRUD solo devuelve el UUID del documento. */
  private nombrePorDefecto(control: string): string {
    switch (control) {
      case "rutArchivo":
        return "RUT.pdf";
      case "certificadoRup":
      case "rupArchivo":
        return "RUP.pdf";
      case "declaracionRentaArchivo":
        return "Declaración de renta.pdf";
      default:
        return "Documento.pdf";
    }
  }

  /** Descripción funcional para el visor de documentos recuperados. */
  private descripcionPorDefecto(control: string): string {
    switch (control) {
      case "rutArchivo":
        return "Registro Único Tributario (RUT) del proveedor";
      case "certificadoRup":
      case "rupArchivo":
        return "Certificado RUP del proveedor";
      case "declaracionRentaArchivo":
        return "Declaración de renta del proveedor";
      default:
        return "Documento del proveedor";
    }
  }

  private actualizar(
    control: string,
    cambios: Partial<DocumentoRegistro>,
  ): void {
    this.documentosState.update((documentos) => ({
      ...documentos,
      [control]: {
        ...documentos[control],
        ...cambios,
      },
    }));
  }

  private siguienteSolicitud(control: string): number {
    const token = (this.solicitudes.get(control) ?? 0) + 1;
    this.solicitudes.set(control, token);
    return token;
  }

  private esSolicitudVigente(control: string, token: number): boolean {
    return this.solicitudes.get(control) === token;
  }

  private mensajeErrorReferencia(): string {
    return "El archivo se cargó al gestor documental, pero no se pudo registrar su referencia. Usa Reintentar sin volver a subirlo.";
  }

  private mensajeErrorPersistencia(error: unknown): string {
    const valor = error as { status?: number } | null;
    if (valor?.status === 401 || valor?.status === 403) {
      return "La sesión expiró o no tiene permisos para guardar la referencia.";
    }
    if (valor?.status === 0) {
      return "No hay conexión con el servicio de proveedores.";
    }
    return "No se pudo guardar la referencia del documento.";
  }

  private mensajeError(error: unknown): string {
    const valor = error as
      | { status?: number; message?: string; error?: { Message?: string } }
      | null;

    if (valor?.status === 401 || valor?.status === 403) {
      return "La sesión expiró o no tiene permisos para cargar documentos.";
    }
    if (valor?.status === 0) {
      return "No hay conexión con el gestor documental.";
    }

    if (error instanceof Error && error.message) {
      return error.message;
    }

    return "No se pudo cargar el documento al gestor documental. Intenta nuevamente.";
  }
}
