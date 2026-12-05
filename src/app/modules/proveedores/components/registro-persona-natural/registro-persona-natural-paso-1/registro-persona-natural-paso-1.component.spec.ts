/// <reference types="jest" />

import { FormControl, FormGroup } from "@angular/forms";
import { RegistroPersonaNaturalPaso1Component } from "./registro-persona-natural-paso-1.component";
import { CatalogosPersonaNaturalPaso1 } from "../registro-persona-natural-catalogos.service";

describe("RegistroPersonaNaturalPaso1Component", () => {
  function crearComponente(): RegistroPersonaNaturalPaso1Component {
    const componente = new RegistroPersonaNaturalPaso1Component();
    componente.catalogos = {
      tiposDocumento: [
        { id: 3, nombre: "Cédula", codigo: "CC" },
        { id: 7, nombre: "NIT", codigo: "NIT" },
        { id: 9, nombre: "Pasaporte", codigo: "PAS" },
      ],
      paises: [
        { id: 48, nombre: "Colombia" },
        { id: 96, nombre: "Países Bajos" },
      ],
      genero: [],
      perfilRolPrincipal: [],
      grupoEtnico: [
        { id: 1, nombre: "No aplica", codigo: "NO APLICA" },
        { id: 2, nombre: "Documento", codigo: "DOC_POBLACION" },
      ],
      seReconoceComo: [],
      orientacionSexual: [],
      estadoCivil: [],
      discapacidad: [
        { id: 1, nombre: "No aplica", codigo: "NO APLICA" },
        { id: 2, nombre: "Documento", codigo: "DOC_DISCAPACIDAD" },
      ],
      tiposVia: [],
      tiposInterior: [],
      canalesContacto: [],
    } as CatalogosPersonaNaturalPaso1;
    return componente;
  }

  it("filtra tipos de documento no válidos para persona natural", () => {
    const componente = crearComponente();
    expect(componente.opcionesTipoDocumento.map((opcion) => opcion.codigo))
      .toEqual(["CC", "PAS"]);
  });

  it("excluye códigos DOC_ de grupo étnico y discapacidad", () => {
    const componente = crearComponente();
    expect(componente.opcionesGrupoEtnico.map((opcion) => opcion.codigo))
      .toEqual(["NO APLICA"]);
    expect(componente.opcionesDiscapacidad.map((opcion) => opcion.codigo))
      .toEqual(["NO APLICA"]);
  });

  it("reconoce Colombia como residencia nacional", () => {
    const componente = crearComponente();
    componente.residenciaForm = new FormGroup({
      paisResidencia: new FormControl(48),
    });
    expect(componente.esResidenciaColombia).toBe(true);
    componente.residenciaForm.get("paisResidencia")?.setValue(96);
    expect(componente.esResidenciaColombia).toBe(false);
  });
});
