import { HttpClient, HttpParams } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { environment } from "src/environments/environment";

export interface TiposDocumentoProveedor {
  rut: number;
  rup: number;
  declaracionRenta: number;
}

interface ParametroRespuesta {
  Id?: number;
  CodigoAbreviacion?: string;
  Activo?: boolean;
}

/**
 * Resuelve los ids de los soportes documentales por código contra
 * parametros_crud. Los ids de environment quedan solo como respaldo.
 */
@Injectable({ providedIn: "root" })
export class TipoDocumentoProveedorService {
  private cache?: Promise<TiposDocumentoProveedor>;

  constructor(private readonly http: HttpClient) {}

  resolver(): Promise<TiposDocumentoProveedor> {
    if (!this.cache) {
      this.cache = this.cargar();
    }
    return this.cache;
  }

  private async cargar(): Promise<TiposDocumentoProveedor> {
    const respaldo: TiposDocumentoProveedor = {
      rut: environment.TIPO_DOCUMENTO_PROVEEDOR.RUT,
      rup: environment.TIPO_DOCUMENTO_PROVEEDOR.RUP,
      declaracionRenta:
        environment.TIPO_DOCUMENTO_PROVEEDOR.DECLARACION_RENTA,
    };
    try {
      const base = environment.PARAMETROS_SERVICE.replace(/\/+$/, "");
      const params = new HttpParams()
        .set(
          "query",
          "TipoParametroId.CodigoAbreviacion:TIP_DOC_PROV,Activo:true",
        )
        .set("limit", "100")
        .set("sortby", "Id")
        .set("order", "asc");
      const respuesta = await firstValueFrom(
        this.http.get<unknown>(`${base}/parametro`, { params }),
      );
      const registros = this.extraerRegistros(respuesta);
      const porCodigo = new Map<string, number>();
      for (const registro of registros) {
        const codigo = (registro.CodigoAbreviacion ?? "").trim().toUpperCase();
        if (registro.Activo !== false && codigo && typeof registro.Id === "number") {
          porCodigo.set(codigo, registro.Id);
        }
      }
      return {
        rut: porCodigo.get("RUT") ?? respaldo.rut,
        rup: porCodigo.get("RUP") ?? respaldo.rup,
        declaracionRenta:
          porCodigo.get("DECLARACION_RENTA") ?? respaldo.declaracionRenta,
      };
    } catch (error) {
      console.error(
        "No se pudieron resolver los tipos de documento de proveedores; se usan los ids de environment.",
        error,
      );
      return respaldo;
    }
  }

  private extraerRegistros(respuesta: unknown): ParametroRespuesta[] {
    if (Array.isArray(respuesta)) {
      return respuesta as ParametroRespuesta[];
    }
    if (respuesta && typeof respuesta === "object") {
      const data = (respuesta as { Data?: unknown }).Data;
      if (Array.isArray(data)) {
        return data as ParametroRespuesta[];
      }
    }
    return [];
  }
}
