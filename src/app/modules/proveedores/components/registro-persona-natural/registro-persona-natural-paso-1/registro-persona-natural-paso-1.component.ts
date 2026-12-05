import { Component, EventEmitter, Input, Output } from "@angular/core";
import { FormGroup } from "@angular/forms";
import {
  CatalogosPersonaNaturalPaso1,
  OpcionNatural,
} from "../registro-persona-natural-catalogos.service";
import { ContactoMid } from "../../../services/gestion-personas-mid.models";
import {
  ClaveGeografiaNatural,
  EstadoCatalogoNatural,
  EstadoListaNatural,
} from "../registro-persona-natural.component";

@Component({
  selector: "app-registro-persona-natural-paso-1",
  templateUrl: "./registro-persona-natural-paso-1.component.html",
  styleUrls: ["./registro-persona-natural-paso-1.component.scss"],
  standalone: false,
})
export class RegistroPersonaNaturalPaso1Component {
  readonly fechaMaxima = new Date();
  @Input({ required: true }) identificacionForm!: FormGroup;
  @Input({ required: true }) caracterizacionForm!: FormGroup;
  @Input({ required: true }) experienciaForm!: FormGroup;
  @Input({ required: true }) tributarioForm!: FormGroup;
  @Input({ required: true }) residenciaForm!: FormGroup;
  @Input({ required: true }) contactoForm!: FormGroup;
  @Input() contactosMid: ContactoMid[] = [];
  @Input() catalogos: CatalogosPersonaNaturalPaso1 | null = null;
  @Input() estadoCatalogos: EstadoCatalogoNatural = { cargando: false, error: null };
  @Input() geografia!: Record<ClaveGeografiaNatural, EstadoListaNatural>;
  @Output() reintentarCatalogos = new EventEmitter<void>();
  @Output() reintentarGeografia = new EventEmitter<ClaveGeografiaNatural>();

  readonly opcionesSiNo = [
    { id: true, nombre: 'Sí' },
    { id: false, nombre: 'No' },
  ];

  /** Referencia estable para no recrear el arreglo en cada detección de cambios. */
  private readonly sinOpciones: OpcionNatural[] = [];

  opciones(clave: keyof CatalogosPersonaNaturalPaso1): OpcionNatural[] {
    return this.catalogos?.[clave] ?? this.sinOpciones;
  }

  /**
   * Tipos de documento válidos para una persona natural proveedora.
   * Se excluyen NIT, DIEPJ, CODE, INT, CD, CRSI, RC y TI.
   */
  get opcionesTipoDocumento(): OpcionNatural[] {
    const permitidos = new Set([
      "CC",
      "CE",
      "TE",
      "PAS",
      "DIE",
      "IEDD",
      "SIED",
    ]);
    return this.opciones("tiposDocumento").filter((opcion) =>
      permitidos.has((opcion.codigo ?? "").trim().toUpperCase()),
    );
  }

  /** Opciones de grupo étnico sin los códigos auxiliares DOC_*. */
  get opcionesGrupoEtnico(): OpcionNatural[] {
    return this.opciones("grupoEtnico").filter(
      (opcion) => !(opcion.codigo ?? "").trim().toUpperCase().startsWith("DOC_"),
    );
  }

  /** Opciones de discapacidad sin los códigos auxiliares DOC_*. */
  get opcionesDiscapacidad(): OpcionNatural[] {
    return this.opciones("discapacidad").filter(
      (opcion) => !(opcion.codigo ?? "").trim().toUpperCase().startsWith("DOC_"),
    );
  }

  /** true cuando el país de residencia seleccionado es Colombia. */
  get esResidenciaColombia(): boolean {
    const id = this.residenciaForm.get("paisResidencia")?.value;
    const pais = this.opciones("paises").find(
      (opcion) => opcion.id === Number(id),
    );
    return !!pais
      && pais.nombre
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase() === "colombia";
  }

  /** true cuando el control es obligatorio, está vacío y fue tocado. */
  errorRequerido(form: FormGroup, control: string): boolean {
    const campo = form.get(control);
    return !!campo && campo.touched && campo.hasError("required");
  }

  /** true cuando el control tocado tiene el error indicado. */
  errorCampo(form: FormGroup, control: string, error: string): boolean {
    const campo = form.get(control);
    return !!campo && campo.touched && campo.hasError(error);
  }

  /** true cuando la confirmación tocada no coincide con el campo principal. */
  errorCoinciden(form: FormGroup, confirmacion: string): boolean {
    const campo = form.get(confirmacion);
    const error = form.getError("camposNoCoinciden") as {
      campoConfirmacion?: string;
    } | null;
    return (
      !!campo &&
      campo.touched &&
      error?.campoConfirmacion === confirmacion
    );
  }

  reintentar(clave: ClaveGeografiaNatural): void {
    this.reintentarGeografia.emit(clave);
  }

  get paisResidenciaNombre(): string {
    return (
      this.opciones("paises").find(
        (pais) =>
          pais.nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase() ===
          "colombia",
      )?.nombre ?? ""
    );
  }

  get tieneHijosAfirmativo(): boolean {
    return this.caracterizacionForm.get("tieneHijos")?.value === true;
  }

  incrementarMeses(    controlName: "experienciaLaboralTotal" | "experienciaProfesional"
  ): void {
    const control = this.experienciaForm.get(controlName);

    if (!control) {
      return;
    }

    const valorActual = Number(control.value) || 0;
    control.setValue(valorActual + 1);
    control.markAsDirty();
  }

  decrementarMeses(
    controlName: "experienciaLaboralTotal" | "experienciaProfesional"
  ): void {
    const control = this.experienciaForm.get(controlName);

    if (!control) {
      return;
    }

    const valorActual = Number(control.value) || 0;
    control.setValue(Math.max(0, valorActual - 1));
    control.markAsDirty();
  }

  /** Equivalencia en años de los meses registrados. */
  equivalenciaAnios(
    controlName: "experienciaLaboralTotal" | "experienciaProfesional",
  ): string {
    const meses = Number(this.experienciaForm.get(controlName)?.value) || 0;
    return (meses / 12).toFixed(1);
  }
}
