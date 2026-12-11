/// <reference types="jest" />

import { ChangeDetectorRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { FormBuilder } from "@angular/forms";
import { RegistroPersonaNaturalComponent } from "./registro-persona-natural.component";
import { RegistroPersonaNaturalCatalogosService } from "./registro-persona-natural-catalogos.service";
import { DocumentosRegistroService } from "../../services/documentos-registro.service";
import { AlertService } from "src/app/shared/services/alert.service";
import { GestionPersonasMidService } from "../../services/gestion-personas-mid.service";
import { UserService } from "src/app/core/services/user.service";
import { ActivatedRoute } from "@angular/router";

describe("RegistroPersonaNaturalComponent (validaciones)", () => {
  let componente: RegistroPersonaNaturalComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        RegistroPersonaNaturalComponent,
        FormBuilder,
        { provide: Router, useValue: {} },
        { provide: ActivatedRoute, useValue: {} },
        { provide: DocumentosRegistroService, useValue: {} },
        { provide: AlertService, useValue: {} },
        { provide: RegistroPersonaNaturalCatalogosService, useValue: {} },
        { provide: GestionPersonasMidService, useValue: {} },
        { provide: UserService, useValue: {} },
        { provide: ChangeDetectorRef, useValue: { detectChanges: () => undefined } },
      ],
    });
    componente = TestBed.inject(RegistroPersonaNaturalComponent);
  });

  it("exige país de nacimiento y país de residencia", () => {
    const paisNacimiento = componente.personaNaturalForm.get(
      "identificacion.paisNacimiento",
    );
    const paisResidencia = componente.personaNaturalForm.get(
      "residencia.paisResidencia",
    );
    paisNacimiento?.markAsTouched();
    expect(paisNacimiento?.hasError("required")).toBe(true);
    expect(paisResidencia?.hasError("required")).toBe(true);
  });

  it("exige los valores cuando el booleano tributario está activo", () => {
    componente.personaNaturalForm
      .get("tributario.medicinaPrepagada")
      ?.setValue(true);
    componente.personaNaturalForm.get("tributario.cuentaAfc")?.setValue(true);
    componente.personaNaturalForm
      .get("tributario.aportesPensionVoluntaria")
      ?.setValue(true);
    for (const campo of [
      "tributario.valorUvtPrepagada",
      "tributario.interesViviendaAfc",
      "tributario.valorAfc",
      "tributario.valorPensionVoluntaria",
    ]) {
      expect(componente.personaNaturalForm.get(campo)?.hasError("required"))
        .toBe(true);
    }
  });

  it("desmarca los dependientes cuando no hay personas a cargo", () => {
    const personas = componente.personaNaturalForm.get(
      "caracterizacion.personasACargo",
    );
    const dependiente = componente.personaNaturalForm.get(
      "caracterizacion.dependienteHijoMejorEdad",
    );
    personas?.setValue(true);
    dependiente?.setValue(true);
    personas?.setValue(false);
    expect(dependiente?.value).toBe(false);
  });
});
