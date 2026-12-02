import { Component, EventEmitter, Input, Output } from "@angular/core";
import { FormGroup } from "@angular/forms";
import { MatDialog } from "@angular/material/dialog";
import { DocumentoPreviewComponent } from "src/app/shared/components/documento-preview/documento-preview.component";
import { base64ABlob, descargarBlob } from "src/app/shared/utils/archivo.util";
import { environment } from "src/environments/environment";
import { DocumentosRegistroService } from "../../../services/documentos-registro.service";

/** Tamaño máximo por soporte, alineado con el tipo de documento 207. */
const TAMANO_MAXIMO_PDF = 5 * 1024 * 1024;

@Component({
  selector: "registro-persona-juridica-paso-3",
  templateUrl: "./registro-persona-juridica-paso-3.component.html",
  styleUrls: ["./registro-persona-juridica-paso-3.component.scss"],
  standalone: false,
})
export class RegistroPersonaJuridicaPaso3Component {
  @Input() formulario: FormGroup = new FormGroup({});
  @Input({ required: true }) documentosService!: DocumentosRegistroService;
  @Output() formularioChange = new EventEmitter<FormGroup>();

  /** Errores de validación local independientes por soporte. */
  errorRut: string | null = null;
  errorRup: string | null = null;

  readonly tipoDocumentoId = environment.TIPO_DOCUMENTO.PROVEEDORES;

  constructor(private readonly dialog: MatDialog) {}

  get tieneRup(): boolean {
    return this.formulario.get("tieneRup")?.value === true;
  }

  get nombreRut(): string | null {
    return (
      this.documentosService.nombre("rutArchivo")
      ?? this.archivo("rutArchivo")?.name
      ?? null
    );
  }

  get nombreRup(): string | null {
    return (
      this.documentosService.nombre("rupArchivo")
      ?? this.archivo("rupArchivo")?.name
      ?? null
    );
  }

  get tamanoRut(): string | null {
    return this.formatearTamano(
      this.documentosService.tamano("rutArchivo")
        ?? this.archivo("rutArchivo")?.size,
    );
  }

  get tamanoRup(): string | null {
    return this.formatearTamano(
      this.documentosService.tamano("rupArchivo")
        ?? this.archivo("rupArchivo")?.size,
    );
  }

  get faltaRut(): boolean {
    const campo = this.formulario.get("rutArchivo");
    return (
      !!campo
      && campo.touched
      && campo.hasError("required")
      && !this.documentosService.tieneDocumento("rutArchivo")
    );
  }

  get faltaRup(): boolean {
    const campo = this.formulario.get("rupArchivo");
    return (
      !!campo
      && campo.touched
      && campo.hasError("required")
      && !this.documentosService.tieneDocumento("rupArchivo")
    );
  }

  estaSubiendo(control: string): boolean {
    return this.documentosService.estaSubiendo(control);
  }

  tieneError(control: string): boolean {
    return this.documentosService.tieneError(control);
  }

  errorDocumento(control: string): string | null {
    return this.documentosService.error(control);
  }

  onRutSeleccionado(evento: Event): void {
    this.seleccionarPdf(
      evento,
      "rutArchivo",
      "RUT",
      "errorRut",
      "Registro Único Tributario (RUT) del proveedor",
    );
  }

  onRupSeleccionado(evento: Event): void {
    this.seleccionarPdf(
      evento,
      "rupArchivo",
      "certificado RUP",
      "errorRup",
      "Certificado RUP del proveedor",
    );
  }

  alCambiarRup(activado: boolean): void {
    this.formulario.get("tieneRup")?.setValue(activado);
    const controlRup = this.formulario.get("rupArchivo");
    if (!activado) {
      controlRup?.setValue(null);
      this.errorRup = null;
      this.documentosService.quitar("rupArchivo");
    }
    controlRup?.updateValueAndValidity();
    this.emitirCambio();
  }

  visualizarRut(): void {
    void this.visualizar("rutArchivo");
  }

  visualizarRup(): void {
    void this.visualizar("rupArchivo");
  }

  descargarRut(): void {
    void this.descargar("rutArchivo");
  }

  descargarRup(): void {
    void this.descargar("rupArchivo");
  }

  reintentar(control: string): void {
    void this.documentosService.reintentar(control).then(() => {
      this.emitirCambio();
    });
  }

  quitarArchivo(control: string): void {
    this.formulario.get(control)?.setValue(null);
    this.formulario.get(control)?.markAsTouched();
    this.formulario.get(control)?.updateValueAndValidity();
    this.documentosService.quitar(control);
    if (control === "rutArchivo") {
      this.errorRut = null;
    } else {
      this.errorRup = null;
    }
    this.emitirCambio();
  }

  emitirCambio(): void {
    this.formularioChange.emit(this.formulario);
  }

  private seleccionarPdf(
    evento: Event,
    control: string,
    etiqueta: string,
    campoError: "errorRut" | "errorRup",
    descripcion: string,
  ): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0] ?? null;
    // Permite volver a seleccionar el mismo archivo después de reemplazarlo.
    entrada.value = "";

    if (!archivo) {
      return;
    }
    if (archivo.type !== "application/pdf") {
      this[campoError] = `El ${etiqueta} debe ser un archivo PDF.`;
      return;
    }
    if (archivo.size > TAMANO_MAXIMO_PDF) {
      this[campoError] = `El ${etiqueta} no puede superar los 5 MB.`;
      return;
    }

    this[campoError] = null;
    const campo = this.formulario.get(control);
    campo?.setValue(archivo);
    campo?.markAsTouched();
    campo?.updateValueAndValidity();
    this.emitirCambio();

    void this.documentosService
      .subir(control, archivo, this.tipoDocumentoId, descripcion)
      .then(() => this.emitirCambio());
  }

  private async visualizar(control: string): Promise<void> {
    const documento = this.documentosService.documento(control);
    const archivoLocal = documento?.archivo ?? this.archivo(control);

    if (!documento && !archivoLocal) {
      return;
    }

    // Evita apilar dos visores si el usuario hace doble clic en "Visualizar".
    if (this.dialog.openDialogs.length > 0) {
      return;
    }

    /*
     * El visor se abre de inmediato. Si el `File` sigue en memoria se usa
     * directamente (sin red); si ya no está, el visor descarga el documento y
     * muestra allí su propio estado de carga.
     */
    this.dialog.open(DocumentoPreviewComponent, {
      width: "min(1100px, 94vw)",
      maxWidth: "94vw",
      height: "min(88vh, 900px)",
      maxHeight: "92vh",
      panelClass: "documento-preview-panel",
      ariaLabelledBy: "documento-preview-title",
      data: {
        nombre: documento?.nombre ?? archivoLocal?.name ?? "Documento",
        archivo: archivoLocal ?? undefined,
        cargarBase64: archivoLocal
          ? undefined
          : () => this.documentosService.obtenerBase64(control),
        tamano: documento?.tamano ?? archivoLocal?.size,
        tipoDocumento: this.etiquetaControl(control),
        descripcion: documento?.descripcion,
        fecha: new Date(),
      },
    });
  }

  private async descargar(control: string): Promise<void> {
    const documento = this.documentosService.documento(control);
    const archivoLocal = documento?.archivo ?? this.archivo(control);

    if (!documento && !archivoLocal) {
      return;
    }

    let base64: string | null = null;
    try {
      base64 = await this.documentosService.obtenerBase64(control);
    } catch (error) {
      console.error("No se pudo obtener el documento desde Nuxeo:", error);
    }

    const nombre = documento?.nombre ?? archivoLocal?.name ?? "documento.pdf";

    if (base64) {
      descargarBlob(base64ABlob(base64), nombre);
      return;
    }

    if (archivoLocal) {
      descargarBlob(archivoLocal, nombre);
    }
  }

  private archivo(control: string): File | null {
    const valor = this.formulario.get(control)?.value;
    return valor instanceof File ? valor : null;
  }

  private etiquetaControl(control: string): string {
    return control === "rutArchivo"
      ? "Registro Único Tributario (RUT)"
      : "Certificado RUP";
  }

  private formatearTamano(bytes: number | undefined): string | null {
    if (!bytes) {
      return null;
    }
    const megas = bytes / (1024 * 1024);
    return megas >= 1
      ? `${megas.toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
}
