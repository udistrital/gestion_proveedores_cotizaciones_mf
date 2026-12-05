/// <reference types="jest" />

import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { TipoDocumentoProveedorService } from "./tipo-documento-proveedor.service";
import { environment } from "src/environments/environment";

describe("TipoDocumentoProveedorService", () => {
  let service: TipoDocumentoProveedorService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TipoDocumentoProveedorService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(TipoDocumentoProveedorService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("resuelve los ids por código", async () => {
    const promesa = service.resolver();
    const base = environment.PARAMETROS_SERVICE.replace(/\/+$/, "");
    const peticion = http.expectOne(
      (req) => req.url === `${base}/parametro`,
    );
    expect(peticion.request.params.get("query")).toContain("TIP_DOC_PROV");
    peticion.flush({
      Data: [
        { Id: 9001, CodigoAbreviacion: "RUT", Activo: true },
        { Id: 9002, CodigoAbreviacion: "RUP", Activo: true },
        { Id: 9003, CodigoAbreviacion: "DECLARACION_RENTA", Activo: true },
      ],
    });
    await expect(promesa).resolves.toEqual({
      rut: 9001,
      rup: 9002,
      declaracionRenta: 9003,
    });
  });

  it("usa el respaldo de environment si el catálogo falla", async () => {
    const promesa = service.resolver();
    const base = environment.PARAMETROS_SERVICE.replace(/\/+$/, "");
    http.expectOne((req) => req.url === `${base}/parametro`).flush(
      { Message: "error" },
      { status: 500, statusText: "Server Error" },
    );
    await expect(promesa).resolves.toEqual({
      rut: environment.TIPO_DOCUMENTO_PROVEEDOR.RUT,
      rup: environment.TIPO_DOCUMENTO_PROVEEDOR.RUP,
      declaracionRenta: environment.TIPO_DOCUMENTO_PROVEEDOR.DECLARACION_RENTA,
    });
  });
});
