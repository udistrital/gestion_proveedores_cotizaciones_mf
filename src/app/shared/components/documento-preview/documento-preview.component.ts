import {
  ChangeDetectorRef,
  Component,
  Inject,
  NgZone,
  OnDestroy,
  OnInit,
} from "@angular/core";
import { MAT_DIALOG_DATA, MatDialogRef } from "@angular/material/dialog";
import type { PDFDocumentProxy } from "ng2-pdf-viewer";
import { take } from "rxjs/operators";
import {
  base64ABlob,
  base64ABytes,
  descargarBlob,
} from "src/app/shared/utils/archivo.util";
import { environment } from "src/environments/environment";

export interface DocumentoPreviewData {
  nombre: string;
  /** Contenido ya disponible en memoria (se prefiere sobre la descarga). */
  base64?: string;
  archivo?: File;
  /**
   * Descarga diferida del documento (por ejemplo, desde el gestor
   * documental). Permite abrir el visor de inmediato y mostrar el estado de
   * carga dentro del diálogo.
   */
  cargarBase64?: () => Promise<string | null>;
  /** Peso del documento en bytes, para orientar al usuario en la espera. */
  tamano?: number;
  tipoDocumento?: string;
  descripcion?: string;
  fecha?: string | Date;
}

const UMBRAL_AVISO_TAMANO = 2 * 1024 * 1024;
const TIMEOUT_RENDER_MS = 15_000;

/**
 * Visor de documentos en un diálogo Material.
 *
 * Acepta el archivo local (mientras se está cargando), el base64 que devuelve
 * el gestor documental o una función para descargarlo de forma diferida. El
 * PDF se renderiza con `ng2-pdf-viewer`, con controles de página, zoom y
 * rotación.
 *
 * La carga arranca en `afterOpened`: si el visor se inicializa durante la
 * animación del diálogo, pdf.js no encuentra un contenedor medible y la
 * página no se pinta hasta que otro ciclo de detección (un hover, por
 * ejemplo) lo fuerza.
 */
@Component({
  selector: "documento-preview-dialog",
  templateUrl: "./documento-preview.component.html",
  styleUrls: ["./documento-preview.component.scss"],
  host: { class: "formulario-material" },
  standalone: false,
})
export class DocumentoPreviewComponent implements OnInit, OnDestroy {
  pdfSrc: Uint8Array | null = null;
  cargando = true;
  mostrarIndicador = true;
  error: string | null = null;
  mensajeCarga = "Cargando documento…";
  page = 1;
  totalPages = 0;
  zoom = 1;
  rotation = 0;

  private bytes: Uint8Array<ArrayBuffer> | null = null;
  private base64Fuente: string | null = null;
  private temporizadorRender: ReturnType<typeof setTimeout> | null = null;
  private paginaRenderizada = false;
  private destruido = false;

  constructor(
    @Inject(MAT_DIALOG_DATA) public readonly data: DocumentoPreviewData,
    private readonly dialogRef: MatDialogRef<DocumentoPreviewComponent>,
    private readonly cdr: ChangeDetectorRef,
    private readonly zone: NgZone,
  ) {}

  ngOnInit(): void {
    this.dialogRef
      .afterOpened()
      .pipe(take(1))
      .subscribe(() => {
        // Fuerza un ciclo para que ng2-pdf-viewer vea el contenedor visible.
        this.cdr.detectChanges();
        void this.cargar();
      });
  }

  ngOnDestroy(): void {
    this.destruido = true;
    this.cancelarTemporizador();
    this.pdfSrc = null;
    this.bytes = null;
    this.base64Fuente = null;
  }

  get subtitulo(): string {
    const principal = this.data.tipoDocumento ?? this.data.descripcion;
    const partes = [principal, this.fechaFormateada].filter(
      (parte): parte is string => !!parte,
    );
    return partes.join(" · ");
  }

  get fechaFormateada(): string | null {
    if (!this.data.fecha) {
      return null;
    }
    const fecha = new Date(this.data.fecha);
    if (Number.isNaN(fecha.getTime())) {
      return null;
    }
    return new Intl.DateTimeFormat("es-CO", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(fecha);
  }

  get porcentajeZoom(): string {
    return `${Math.round(this.zoom * 100)}%`;
  }

  /** Peso legible y aviso de espera cuando el documento es grande. */
  get pistaTamano(): string | null {
    const tamano = this.data.tamano;
    if (!tamano || tamano <= 0) {
      return null;
    }

    const peso = this.formatearTamano(tamano);
    return tamano >= UMBRAL_AVISO_TAMANO
      ? `Documento de ${peso}. La primera vista puede tardar unos segundos.`
      : `Documento de ${peso}.`;
  }

  get controlesDeshabilitados(): boolean {
    return this.cargando || !!this.error || !this.pdfSrc;
  }

  async cargar(): Promise<void> {
    if (this.destruido) {
      return;
    }

    this.aplicar(() => {
      this.error = null;
      this.cargando = true;
      this.mostrarIndicador = true;
      this.pdfSrc = null;
      this.bytes = null;
      this.base64Fuente = null;
      this.paginaRenderizada = false;
      this.mensajeCarga = "Cargando documento…";
      this.page = 1;
      this.totalPages = 0;
      this.zoom = 1;
      this.rotation = 0;
    });

    let remoto = false;

    try {
      let bytes: Uint8Array<ArrayBuffer>;
      let base64Fuente: string | null = null;

      if (this.data.base64) {
        base64Fuente = this.data.base64;
        bytes = base64ABytes(this.data.base64);
      } else if (this.data.archivo) {
        const buffer = await this.data.archivo.arrayBuffer();
        bytes = new Uint8Array(buffer);
      } else if (this.data.cargarBase64) {
        remoto = true;
        const base64 = await this.data.cargarBase64();
        if (!base64) {
          throw new Error("El gestor documental no devolvió el documento.");
        }
        base64Fuente = base64;
        bytes = base64ABytes(base64);
      } else {
        throw new Error("No se recibió el contenido del documento.");
      }

      /*
       * `File.arrayBuffer()` y las peticiones externas devuelven promesas
       * nativas: la continuación del `await` corre fuera de la zona de
       * Angular. Sin este `aplicar` la vista no se actualiza y el `[src]` del
       * visor no llega a cambiar hasta el siguiente ciclo (un hover, por
       * ejemplo).
       */
      this.aplicar(() => {
        this.base64Fuente = base64Fuente;
        this.bytes = bytes;
        this.mensajeCarga = "Preparando vista previa…";
        this.pdfSrc = bytes;
        this.registrar("documento preparado para el visor");
        this.programarTemporizador();
      });
    } catch (error) {
      console.error("No se pudo preparar el documento para el visor:", error);
      this.aplicar(() => {
        this.error = remoto
          ? "No se pudo descargar el documento desde el gestor documental. Puedes reintentar o descargarlo más tarde."
          : "No se pudo abrir el documento. Verifica que el archivo esté disponible.";
        this.finalizarCarga();
      });
    }
  }

  onLoadComplete(pdf: PDFDocumentProxy): void {
    this.aplicar(() => {
      this.totalPages = pdf.numPages;
      this.page = Math.min(Math.max(this.page, 1), Math.max(pdf.numPages, 1));
      this.mensajeCarga = "Preparando vista previa…";
      this.registrar(`after-load-complete (${pdf.numPages} páginas)`);
    });
  }

  onPagesInitialized(): void {
    this.registrar("pages-initialized");
  }

  onPageRendered(): void {
    this.aplicar(() => {
      this.paginaRenderizada = true;
      this.registrar("page-rendered");
      this.finalizarCarga();
    });
  }

  onPageChange(page: number): void {
    this.aplicar(() => {
      this.page = page;
    });
  }

  onViewerError(error: unknown): void {
    console.error("Error al renderizar el PDF:", error);
    this.aplicar(() => {
      this.registrar("error del visor");
      this.error =
        "No se pudo renderizar el documento. Puedes descargarlo e intentar abrirlo en tu equipo.";
      this.finalizarCarga();
    });
  }

  paginaAnterior(): void {
    if (this.page > 1) {
      this.page -= 1;
    }
  }

  paginaSiguiente(): void {
    if (this.page < this.totalPages) {
      this.page += 1;
    }
  }

  ampliar(): void {
    this.zoom = Math.min(3, Number((this.zoom + 0.25).toFixed(2)));
  }

  reducir(): void {
    this.zoom = Math.max(0.5, Number((this.zoom - 0.25).toFixed(2)));
  }

  ajustar(): void {
    this.zoom = 1;
    this.rotation = 0;
  }

  rotar(): void {
    this.rotation = (this.rotation + 90) % 360;
  }

  descargar(): void {
    const blob = this.crearBlob();
    if (!blob) {
      return;
    }

    descargarBlob(blob, this.data.nombre);
  }

  abrirNuevaPestana(): void {
    const blob = this.crearBlob();
    if (!blob) {
      return;
    }

    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  cerrar(): void {
    this.dialogRef.close();
  }

  private finalizarCarga(): void {
    this.cargando = false;
    this.mostrarIndicador = false;
    this.cancelarTemporizador();
  }

  private programarTemporizador(): void {
    this.cancelarTemporizador();
    this.temporizadorRender = setTimeout(() => {
      if (!this.cargando || this.paginaRenderizada) {
        return;
      }

      this.registrar("tiempo de espera agotado sin page-rendered");
      this.aplicar(() => {
        this.error =
          "El documento tardó demasiado en mostrarse. Puedes reintentar o descargarlo.";
        this.finalizarCarga();
      });
    }, TIMEOUT_RENDER_MS);
  }

  /**
   * Aplica cambios de estado garantizando que Angular los refleje. Las
   * promesas nativas (`File.arrayBuffer`) y los eventos de pdf.js pueden
   * ejecutarse fuera de la zona, donde no hay detección de cambios automática.
   */
  private aplicar(accion: () => void): void {
    if (this.destruido) {
      return;
    }

    if (NgZone.isInAngularZone()) {
      accion();
      this.cdr.markForCheck();
      return;
    }

    this.zone.run(() => {
      accion();
      this.cdr.detectChanges();
    });
  }

  private cancelarTemporizador(): void {
    if (this.temporizadorRender) {
      clearTimeout(this.temporizadorRender);
      this.temporizadorRender = null;
    }
  }

  private formatearTamano(bytes: number): string {
    if (bytes >= 1024 * 1024) {
      const megas = bytes / (1024 * 1024);
      return `${megas.toLocaleString("es-CO", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  private crearBlob(): Blob | null {
    try {
      /*
       * pdf.js transfiere el buffer del PDF al worker, así que `bytes` deja de
       * ser legible. Para descargar se reconstruye desde el `File` original o
       * desde el base64 recibido.
       */
      if (this.data.archivo) {
        return this.data.archivo;
      }

      const base64 = this.base64Fuente ?? this.data.base64;
      if (base64) {
        return base64ABlob(base64);
      }
    } catch (error) {
      console.error("No se pudo preparar la descarga del documento:", error);
    }
    return null;
  }

  private registrar(mensaje: string): void {
    if (!environment.production) {
      console.info(`[visor] ${mensaje}`);
    }
  }
}
