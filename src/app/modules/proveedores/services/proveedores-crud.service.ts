import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { defer, map, Observable } from "rxjs";
import { environment } from "src/environments/environment";

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

@Injectable({ providedIn: "root" })
export class ProveedoresCrudService {
  constructor(private readonly http: HttpClient) {}

  obtenerTerceroId(proveedorId: number): Observable<number> {
    return defer(() => {
      if (!Number.isSafeInteger(proveedorId) || proveedorId <= 0) {
        throw new Error("El ProveedorId debe ser un entero positivo.");
      }

      const baseUrl = environment.GESTION_PROVEEDORES_CRUD_SERVICE.trim();
      const esHttpLocal =
        !environment.production
        && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(baseUrl);
      if (
        baseUrl === "PENDIENTE_CONFIGURAR"
        || (!/^https:\/\//i.test(baseUrl) && !esHttpLocal)
      ) {
        throw new Error(
          "GESTION_PROVEEDORES_CRUD_SERVICE debe configurarse con la URL base confirmada del CRUD de proveedores.",
        );
      }

      const url = `${baseUrl.replace(/\/+$/, "")}/v1/proveedor/${proveedorId}`;
      return this.http.get<unknown>(url).pipe(
        map((respuesta) => {
          if (!esRegistro(respuesta) || !esRegistro(respuesta["Data"])) {
            throw new Error(
              "El CRUD de proveedores devolvió una respuesta sin el objeto Data documentado.",
            );
          }
          const terceroId = respuesta["Data"]["TerceroId"];
          if (
            typeof terceroId !== "number"
            || !Number.isSafeInteger(terceroId)
            || terceroId <= 0
          ) {
            throw new Error(
              "El CRUD de proveedores no devolvió un TerceroId entero positivo.",
            );
          }
          return terceroId;
        }),
      );
    });
  }
}
