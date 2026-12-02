import { Injectable } from "@angular/core";
import { forkJoin, from, lastValueFrom, Observable } from "rxjs";
import { map, mergeMap } from "rxjs/operators";
import { ArchivoNuxeo } from "./documento-proveedor.models";
import { GestorDocumentalService } from "./gestor-documental.service";

/** Datos mínimos que exige `document/uploadAnyFormat`. */
export interface ArchivoNuxeoInput {
  IdTipoDocumento: number;
  nombre: string;
  file: File | string;
  descripcion?: string;
  metadatos?: Record<string, unknown>;
}

/**
 * Adaptador del gestor documental (Nuxeo).
 *
 * `guardarArchivos` normaliza la respuesta del MID y devuelve directamente
 * los objetos `{ Id, Enlace }`, sin el envelope `res` que entrega el API.
 */
@Injectable({
  providedIn: "root",
})
export class NuxeoService {
  constructor(
    private readonly gestorDocumentalService: GestorDocumentalService,
  ) {}

  /** Convierte un base64 + MIME en una URL de objeto temporal. */
  obtenerUrlFile(base64: string, mimeType: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const url = `data:${mimeType};base64,${base64}`;
      fetch(url)
        .then((res) => res.blob())
        .then((blob) => {
          const file = new File([blob], "archivo", { type: mimeType });
          resolve(URL.createObjectURL(file));
        })
        .catch(reject);
    });
  }

  /** Convierte un `File` a base64 sin el prefijo `data:`. */
  fileABase64(file: File): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result;
        if (typeof result !== "string") {
          reject(new Error("No se pudo leer el archivo seleccionado."));
          return;
        }
        let encoded = result.replace(/^data:(.*,)?/, "");
        if (encoded.length % 4 > 0) {
          encoded += "=".repeat(4 - (encoded.length % 4));
        }
        resolve(encoded);
      };
      reader.onerror = () => {
        reject(new Error("No se pudo leer el archivo seleccionado."));
      };
    });
  }

  /**
   * Sube uno o varios archivos al gestor documental.
   *
   * Devuelve la lista normalizada de archivos creados en Nuxeo. El API puede
   * responder con `res` único, `res` en arreglo o el documento directo; aquí
   * se cubren las tres formas.
   */
  guardarArchivos(files: ArchivoNuxeoInput[]): Observable<ArchivoNuxeo[]> {
    if (!Array.isArray(files) || files.length === 0) {
      return from([[] as ArchivoNuxeo[]]);
    }

    return forkJoin(
      files.map((file) => from(this.obtenerArchivoEnBase64(file))),
    ).pipe(
      mergeMap((fileDatas: string[]) => {
        const sendFileData = files.map((file, indice) => ({
          IdTipoDocumento: file.IdTipoDocumento,
          nombre: this.normalizarNombre(file.nombre),
          metadatos: file.metadatos ?? {},
          descripcion: file.descripcion ?? "",
          file: fileDatas[indice],
        }));

        return this.gestorDocumentalService
          .post<unknown>("document/uploadAnyFormat", sendFileData)
          .pipe(map((response: unknown) => this.normalizarRespuesta(response)));
      }),
    );
  }

  /** Obtiene el base64 de un documento de Nuxeo por su UUID (`Enlace`). */
  async obtenerPorUUID(uuid: string): Promise<string> {
    try {
      return await lastValueFrom(
        this.gestorDocumentalService.get<unknown>(`document/${uuid}`).pipe(
          map((response: unknown) => {
            if (typeof response === "string" && response) {
              return response;
            }
            const valor = response as Record<string, unknown> | null;
            const datos = valor?.["Data"] as Record<string, unknown> | undefined;
            const cuerpo = valor?.["Body"] as Record<string, unknown> | undefined;
            const archivo =
              valor?.["file"]
              ?? valor?.["File"]
              ?? datos?.["file"]
              ?? datos?.["File"]
              ?? cuerpo?.["file"]
              ?? cuerpo?.["File"];
            if (typeof archivo !== "string" || !archivo) {
              throw new Error(
                'El campo "file" no se encontró en la respuesta.',
              );
            }
            return archivo;
          }),
        ),
      );
    } catch (error) {
      console.error(`Error al obtener el documento con UUID ${uuid}:`, error);
      return "";
    }
  }

  /** Obtiene varios base64 en paralelo; conserva el orden de los UUID. */
  async obtenerPorUUIDs(uuids: string[]): Promise<string[]> {
    try {
      const peticiones = uuids.map((uuid) =>
        this.gestorDocumentalService.get<unknown>(`document/${uuid}`).pipe(
          map((response: unknown) => {
            if (typeof response === "string" && response) {
              return response;
            }
            const valor = response as Record<string, unknown> | null;
            const datos = valor?.["Data"] as Record<string, unknown> | undefined;
            const cuerpo = valor?.["Body"] as Record<string, unknown> | undefined;
            const archivo =
              valor?.["file"]
              ?? valor?.["File"]
              ?? datos?.["file"]
              ?? datos?.["File"]
              ?? cuerpo?.["file"]
              ?? cuerpo?.["File"];
            return typeof archivo === "string" ? archivo : "";
          }),
        ),
      );

      return (await lastValueFrom(forkJoin(peticiones))) as string[];
    } catch (error) {
      console.error("Error al obtener los documentos de Nuxeo:", error);
      return [];
    }
  }

  private async obtenerArchivoEnBase64(file: ArchivoNuxeoInput): Promise<string> {
    if (typeof file.file === "string") {
      return file.file;
    }

    if (file.file instanceof File) {
      return this.fileABase64(file.file);
    }

    throw new Error(
      `Formato de archivo no soportado para ${file.nombre || "archivo sin nombre"}.`,
    );
  }

  /**
   * `uploadAnyFormat` usa la extensión del nombre para crear el archivo
   * temporal y para que Nuxeo detecte el tipo de contenido. Solo se eliminan
   * separadores de ruta para evitar nombres ambiguos.
   */
  private normalizarNombre(nombre: string): string {
    const limpio = (nombre ?? "").replace(/[\\/]/g, "-").trim();
    return limpio || "documento";
  }

  private normalizarRespuesta(response: unknown): ArchivoNuxeo[] {
    const valor = response as Record<string, unknown> | null;
    const posibles =
      valor?.["res"]
      ?? valor?.["Res"]
      ?? valor?.["Data"]
      ?? valor?.["Body"]
      ?? valor;

    if (Array.isArray(posibles)) {
      return posibles
        .map((item) => this.extraerArchivo(item))
        .filter((item): item is ArchivoNuxeo => item !== null);
    }

    const archivo = this.extraerArchivo(posibles);
    return archivo ? [archivo] : [];
  }

  private extraerArchivo(valor: unknown): ArchivoNuxeo | null {
    if (!valor || typeof valor !== "object") {
      return null;
    }
    const registro = valor as Record<string, unknown>;
    const candidato =
      (registro["res"] as Record<string, unknown> | undefined)
      ?? (registro["Res"] as Record<string, unknown> | undefined)
      ?? (registro["Data"] as Record<string, unknown> | undefined)
      ?? (registro["Body"] as Record<string, unknown> | undefined)
      ?? registro;
    if (
      typeof candidato?.["Enlace"] === "string"
      && candidato["Enlace"]
      && candidato?.["Id"] !== undefined
    ) {
      return candidato as unknown as ArchivoNuxeo;
    }
    return null;
  }
}
