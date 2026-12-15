import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { defer, Observable } from "rxjs";
import { environment } from "src/environments/environment";

/**
 * Cliente del gestor documental (Nuxeo).
 *
 * El microfrontend sube los soportes directamente contra
 * `gestor_documental_mid`; este servicio solo centraliza el acceso HTTP y la
 * validación de la URL configurada.
 */
@Injectable({
  providedIn: "root",
})
export class GestorDocumentalService {
  constructor(private readonly http: HttpClient) {}

  get<T>(endpoint: string): Observable<T> {
    return defer(() =>
      this.http.get<T>(`${this.urlBase()}/${this.limpiarEndpoint(endpoint)}`),
    );
  }

  post<T>(endpoint: string, body: unknown): Observable<T> {
    return defer(() =>
      this.http.post<T>(
        `${this.urlBase()}/${this.limpiarEndpoint(endpoint)}`,
        body,
      ),
    );
  }

  private urlBase(): string {
    const base = environment.GESTOR_DOCUMENTAL_SERVICE.trim().replace(/\/+$/, "");
    const esHttpLocal =
      !environment.production
      && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(base);
    if (
      base === "PENDIENTE_CONFIGURAR"
      || (!/^https:\/\//i.test(base) && !esHttpLocal)
    ) {
      throw new Error(
        "GESTOR_DOCUMENTAL_SERVICE debe configurarse con la URL base confirmada del gestor documental.",
      );
    }
    return base;
  }

  private limpiarEndpoint(endpoint: string): string {
    return endpoint.replace(/^\/+/, "");
  }
}
