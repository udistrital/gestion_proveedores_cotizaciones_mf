import { CommonModule } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import { ReactiveFormsModule, FormGroup } from "@angular/forms";
import { MatDialog } from "@angular/material/dialog";
import { MatIconModule } from "@angular/material/icon";
import { DocumentoPreviewComponent } from "src/app/shared/components/documento-preview/documento-preview.component";
import { base64ABlob, descargarBlob } from "src/app/shared/utils/archivo.util";
import { SharedModule } from "src/app/shared/shared.module";
import { environment } from "src/environments/environment";
import { DocumentosRegistroService } from "../../../services/documentos-registro.service";

const TAMANO_MAXIMO_PDF = 5 * 1024 * 1024;

/**
 * Paso 3: soportes documentales (declaración de renta, RUT y RUP).
 *
 * La pregunta "¿Declarante de Renta?" no se duplica aquí: se recibe del paso 1
 * y solo se informa. La obligatoriedad del adjunto la sincroniza el asistente
 * con `tributario.declaranteRenta`.
 *
 * Cada PDF se sube al gestor documental al seleccionarlo. La referencia se
 * guarda desde `DocumentosRegistroService` en cuanto hay ProveedorId.
 */
@Component({
  selector: "app-registro-persona-natural-paso-3",
  templateUrl: "./registro-persona-natural-paso-3.component.html",
  styleUrls: ["./registro-persona-natural-paso-3.component.scss"],
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatIconModule, SharedModule],
})
export class RegistroPersonaNaturalPaso3Component {
  @Input({ required: true })
  documentosForm!: FormGroup;

  @Input({ required: true })
  documentosService!: DocumentosRegistroService;

  /** Valor del paso 1: true si la persona declara renta. */
  @Input() declaranteRenta: boolean | null = null;

  @Output()
  estadoCambio = new EventEmitter<{
    mensaje: string;
    detalle: string;
  }>();

  @Output()
  solicitarPersistencia = new EventEmitter<boolean>();

  /** Pide volver al paso 1 para corregir la condición de declarante. */
  @Output()
  editarDeclaranteRenta = new EventEmitter<void>();

  readonly tipoDocumentoId = environment.TIPO_DOCUMENTO.PROVEEDORES;

  constructor(private readonly dialog: MatDialog) {}

  /** true si el RUP está activo (el control conserva el contrato "si"/"no"). */
  get aplicaRup(): boolean {
    return this.documentosForm.get("aplicaRup")?.value === "si";
  }

  // ── Declaración de renta ────────────────────────────────────────────────

  onDeclaracionRentaSeleccionada(evento: Event): void {
    this.seleccionarPdf(
      evento,
      "declaracionRentaArchivo",
      "Declaración de renta",
      "Declaración de renta del proveedor",
    );
  }

  visualizarDeclaracionRenta(): void {
    void this.visualizar("declaracionRentaArchivo");
  }

  // ── RUT ─────────────────────────────────────────────────────────────────

  onRutArchivoSeleccionado(evento: Event): void {
    this.seleccionarPdf(
      evento,
      "rutArchivo",
      "RUT",
      "Registro Único Tributario (RUT) del proveedor",
    );
  }

  visualizarRut(): void {
    void this.visualizar("rutArchivo");
  }

  descargarRut(): void {
    void this.descargar("rutArchivo");
  }

  // ── RUP ─────────────────────────────────────────────────────────────────

  onCertificadoRupSeleccionado(evento: Event): void {
    this.seleccionarPdf(
      evento,
      "certificadoRup",
      "certificado RUP",
      "Certificado RUP del proveedor",
    );
  }

  visualizarRup(): void {
    void this.visualizar("certificadoRup");
  }

  alternarAplicaRup(activado: boolean): void {
    this.documentosForm.patchValue({
      aplicaRup: activado ? "si" : "no",
    });

    if (!activado) {
      this.documentosForm.patchValue({ certificadoRup: null });
      this.documentosService.quitar("certificadoRup");
    }

    this.solicitarPersistencia.emit(true);
  }

  // ── Estado de la carga ──────────────────────────────────────────────────

  estaSubiendo(control: string): boolean {
    return this.documentosService.estaSubiendo(control);
  }

  tieneError(control: string): boolean {
    return this.documentosService.tieneError(control);
  }

  errorDocumento(control: string): string | null {
    return this.documentosService.error(control);
  }

  reintentar(control: string): void {
    void this.documentosService.reintentar(control).then(() => {
      const error = this.documentosService.error(control);
      if (error) {
        this.emitirEstado("No se pudo completar el cargue", error);
        return;
      }
      this.emitirEstado(
        "Documento cargado",
        "El archivo quedó disponible en el gestor documental.",
      );
      this.solicitarPersistencia.emit(true);
    });
  }

  quitarArchivo(control: string): void {
    this.documentosForm.get(control)?.setValue(null);
    this.documentosForm.get(control)?.markAsTouched();
    this.documentosService.quitar(control);
    this.emitirEstado(
      "Documento retirado",
      "Puedes seleccionar nuevamente el archivo cuando quieras.",
    );
    this.solicitarPersistencia.emit(true);
  }

  // ── Utilidades de archivos ──────────────────────────────────────────────

  private seleccionarPdf(
    evento: Event,
    control: string,
    etiqueta: string,
    descripcion: string,
  ): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0] ?? null;
    input.value = "";

    if (!archivo) {
      return;
    }

    if (!this.esPdfValido(archivo)) {
      this.emitirEstado(
        "Archivo no válido",
        `El ${etiqueta} debe cargarse en formato PDF.`,
      );
      return;
    }

    if (archivo.size > TAMANO_MAXIMO_PDF) {
      this.emitirEstado(
        "Archivo demasiado grande",
        `El ${etiqueta} no puede superar los 5 MB.`,
      );
      return;
    }

    const campo = this.documentosForm.get(control);
    campo?.setValue(archivo);
    campo?.markAsTouched();
    campo?.updateValueAndValidity();

    this.emitirEstado(
      `Cargando ${etiqueta}`,
      "El documento se está subiendo al gestor documental.",
    );

    void this.documentosService
      .subir(control, archivo, this.tipoDocumentoId, descripcion)
      .then(() => {
        const error = this.documentosService.error(control);
        if (error) {
          this.emitirEstado(
            `No se pudo completar el cargue del ${etiqueta}`,
            error,
          );
          return;
        }

        this.emitirEstado(
          `${etiqueta.charAt(0).toUpperCase()}${etiqueta.slice(1)} cargado`,
          `Se cargó correctamente el archivo "${archivo.name}".`,
        );
        this.solicitarPersistencia.emit(true);
      });
  }

  private async visualizar(control: string): Promise<void> {
    const documento = this.documentosService.documento(control);
    const valor = this.documentosForm.get(control)?.value;
    const archivoLocal =
      documento?.archivo ?? (valor instanceof File ? valor : null);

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
    const valor = this.documentosForm.get(control)?.value;
    const archivoLocal =
      documento?.archivo ?? (valor instanceof File ? valor : null);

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

  private esPdfValido(archivo: File): boolean {
    return archivo.type === "application/pdf";
  }

  private emitirEstado(mensaje: string, detalle: string): void {
    this.estadoCambio.emit({ mensaje, detalle });
  }

  private etiquetaControl(control: string): string {
    switch (control) {
      case "declaracionRentaArchivo":
        return "Declaración de renta";
      case "rutArchivo":
        return "Registro Único Tributario (RUT)";
      case "certificadoRup":
        return "Certificado RUP";
      default:
        return "Documento";
    }
  }

  /** true cuando el adjunto de renta es obligatorio y está vacío. */
  get faltaDeclaracionRenta(): boolean {
    const campo = this.documentosForm.get("declaracionRentaArchivo");
    return (
      this.declaranteRenta === true
      && !!campo?.touched
      && !!campo?.hasError("required")
      && !this.documentosService.tieneDocumento("declaracionRentaArchivo")
    );
  }

  /** true cuando el RUT es obligatorio y está vacío. */
  get faltaRut(): boolean {
    const campo = this.documentosForm.get("rutArchivo");
    return (
      !!campo?.touched
      && !!campo?.hasError("required")
      && !this.documentosService.tieneDocumento("rutArchivo")
    );
  }

  /** true cuando el RUP aplica y su certificado está vacío. */
  get faltaRup(): boolean {
    const campo = this.documentosForm.get("certificadoRup");
    return (
      this.aplicaRup
      && !!campo?.touched
      && !!campo?.hasError("required")
      && !this.documentosService.tieneDocumento("certificadoRup")
    );
  }

  get nombreDeclaracionRenta(): string | null {
    return (
      this.documentosService.nombre("declaracionRentaArchivo")
      ?? (this.documentosForm.get("declaracionRentaArchivo")?.value as File | null)
        ?.name
      ?? null
    );
  }

  get nombreRut(): string | null {
    return (
      this.documentosService.nombre("rutArchivo")
      ?? (this.documentosForm.get("rutArchivo")?.value as File | null)?.name
      ?? null
    );
  }

  get nombreRup(): string | null {
    return (
      this.documentosService.nombre("certificadoRup")
      ?? (this.documentosForm.get("certificadoRup")?.value as File | null)?.name
      ?? null
    );
  }
}
