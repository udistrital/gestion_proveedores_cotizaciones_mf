import { ChangeDetectorRef, Component, DestroyRef, OnInit } from "@angular/core";
import { FormControl, FormGroup, Validators, ValidatorFn, ValidationErrors, AbstractControl } from "@angular/forms";
import { ActivatedRoute, Router } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  asapScheduler,
  catchError,
  forkJoin,
  from,
  Observable,
  map,
  observeOn,
  of,
  Subscription,
  switchMap,
  timeout,
} from "rxjs";
import { PasoStepperVisual } from "src/app/shared/components/stepper-visual/stepper-visual.component";
import { textoPlanoDesdeHtml } from "src/app/shared/utils/texto-plano";
import { camposPorPaso } from "./registro-persona-juridica.component.utils";
import {
  CatalogosPersonaJuridica,
  OpcionCatalogo,
  RegistroPersonaJuridicaCatalogosService,
} from "./services/registro-persona-juridica-catalogos.service";
import {
  CatalogosUbicacionesPersonaJuridica,
  OpcionLugar,
  RegistroPersonaJuridicaUbicacionesService,
} from "./services/registro-persona-juridica-ubicaciones.service";
import { RegistroPersonaNaturalCatalogosService } from "../registro-persona-natural/registro-persona-natural-catalogos.service";
import {
  combinarProveedorMidMaterializado,
  mapearColeccionesConsultaProveedorMid,
  mapearConsultaPersonaJuridicaMid,
  normalizarConsultaProveedorPorTerceroMid,
  validarProveedorActivoCompatibleMid,
} from "../../services/gestion-personas-mid.mapper";
import { DocumentosRegistroService } from "../../services/documentos-registro.service";
import { AlertService } from "src/app/shared/services/alert.service";
import {
  esCorreoContactoPagoValido,
  mapearActualizacionDatosBasicosJuridicaMid,
  mapearCuentaBancariaJuridicaMid,
  mapearDatosBasicosJuridicaMid,
} from "../../services/gestion-personas-mid.contract.mapper";
import {
  GestionPersonasMidService,
  ResultadoEnvioMid,
  resumirErrorContratoMid,
  resumirErrorMid,
  resumirRespuestaContratoMid,
  resumirRespuestaMid,
} from "../../services/gestion-personas-mid.service";
import {
  ContactoMid,
  CuentaBancariaMid,
  CuentaBancariaMidRequest,
  DocumentoMid,
  ProveedorMidMaterializado,
  RespuestaMid,
} from "../../services/gestion-personas-mid.models";
import { ResumenRadicacionProveedor } from "../registro-persona-natural/registro-persona-natural-exito/registro-persona-natural-exito.model";
import {
  CatalogosCaracterizacionJuridica,
  mapearCaracterizacionJuridicaMid,
} from "../../services/gestion-personas-caracterizacion.mapper";
import { UserService } from "src/app/core/services/user.service";
import { environment } from "src/environments/environment";

const SOLO_DIGITOS = /^\d+$/;
const NIT = /^\d{1,50}$/;
const DIGITO_VERIFICACION = /^\d$/;
const CORREO = /^[^,:\s@\u0000-\u001F\u007F-\u009F]+@[^,:\s@\u0000-\u001F\u007F-\u009F]+\.[^,:\s@\u0000-\u001F\u007F-\u009F]+$/;
const TELEFONO = /^\+?\d[\d\s().-]*(?:Ext\.\s*\d+)?$/;
const URL_HTTP = /^https?:\/\/[^\s]+$/;
const CUENTA_BANCARIA = /^[^,:\u0000-\u001F\u007F-\u009F]*$/;
const RAZON_SOCIAL_SIN_CONTROLES = /^[^\u0000-\u001F\u007F-\u009F]*$/;

/**
 * Valida que dos controles del mismo grupo coincidan.
 * Si `permitirVacios` es true y ambos están vacíos, no hay error.
 */
function validarCoincidencia(
  campoA: string,
  campoB: string,
  error: string,
  permitirVacios = false,
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const valorA = String(group.get(campoA)?.value ?? "").trim();
    const valorB = String(group.get(campoB)?.value ?? "").trim();
    if (permitirVacios && !valorA && !valorB) {
      return null;
    }
    return valorA === valorB ? null : { [error]: true };
  };
}

function validarTextoRequerido(
  control: AbstractControl,
): ValidationErrors | null {
  return typeof control.value === "string" && control.value.trim()
    ? null
    : { required: true };
}

function validarCorreoOpcional(
  control: AbstractControl,
): ValidationErrors | null {
  if (typeof control.value === "string" && !control.value.trim()) {
    return null;
  }
  return esCorreoContactoPagoValido(
    typeof control.value === "string" ? control.value.trim() : control.value,
  )
    ? null
    : { pattern: true };
}

function validarLongitudRecortada(maximo: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (typeof control.value !== "string") {
      return null;
    }
    const longitud = control.value.trim().length;
    return longitud > maximo
      ? { maxlength: { requiredLength: maximo, actualLength: longitud } }
      : null;
  };
}

function validarMontoCapitalAutorizado(
  control: AbstractControl,
): ValidationErrors | null {
  const valor = control.value;
  if (
    valor === undefined
    || valor === null
    || (typeof valor === "string" && !valor.trim())
  ) {
    return null;
  }
  const monto = typeof valor === "number"
    ? valor
    : typeof valor === "string"
      ? Number(valor)
      : Number.NaN;
  return Number.isFinite(monto) && monto >= 0 && monto < 10_000_000_000_000
    ? null
    : { montoCapitalAutorizado: true };
}

/**
 * Valida el texto visible del editor enriquecido.
 *
 * El editor guarda HTML (`<p><br></p>` cuando está vacío), así que no se
 * puede usar `Validators.required` directo: se cuenta el texto plano y se
 * aplica el máximo de caracteres sobre ese mismo valor.
 */
function validarTextoEnriquecido(maximo: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const texto = textoPlanoDesdeHtml(String(control.value ?? "")).trim();
    if (texto.length === 0) {
      return { required: true };
    }
    return texto.length > maximo
      ? { maxlength: { requiredLength: maximo, actualLength: texto.length } }
      : null;
  };
}

/** Exige el certificado RUP solo cuando el proveedor indicó que aplica. */
function requiereArchivoRup(
  control: AbstractControl,
): ValidationErrors | null {
  const tieneRup = control.parent?.get("tieneRup")?.value;
  return tieneRup === true && !control.value ? { required: true } : null;
}

@Component({
  selector: "app-registro-persona-juridica",
  templateUrl: "./registro-persona-juridica.component.html",
  styleUrls: ["./registro-persona-juridica.component.scss"],
  standalone: false,
  providers: [DocumentosRegistroService],
})
export class RegistroPersonaJuridicaComponent implements OnInit {
  titulo = "Módulo de Registro de Persona Jurídica";
  pasoActual = 1;
  catalogos: CatalogosPersonaJuridica | null = null;
  cargandoCatalogos = false;
  errorCatalogos: string | null = null;
  catalogosSinRegistros = false;
  /** Catálogo CIIU independiente: es el más pesado del formulario. */
  catalogoCiiu: OpcionCatalogo[] = [];
  cargandoCiiu = false;
  errorCiiu: string | null = null;
  pais: OpcionLugar | null = null;
  paises: OpcionLugar[] = [];
  departamentos: OpcionLugar[] = [];
  ciudadesDomicilio: OpcionLugar[] = [];
  departamentosOrigen: OpcionLugar[] = [];
  ciudadesOrigen: OpcionLugar[] = [];
  cargandoDepartamentos = false;
  cargandoCiudadesDomicilio = false;
  cargandoDepartamentosOrigen = false;
  cargandoCiudadesOrigen = false;
  errorDepartamentos: string | null = null;
  errorCiudadesDomicilio: string | null = null;
  errorDepartamentosOrigen: string | null = null;
  errorCiudadesOrigen: string | null = null;
  private solicitudDepartamentos = 0;
  private solicitudCiudadesDomicilio = 0;
  private solicitudDepartamentosOrigen = 0;
  private solicitudCiudadesOrigen = 0;
  private suscripcionCatalogos?: Subscription;
  estadoMensaje = "Sin cambios pendientes";
  estadoDetalle =
    "Los pasos se guardan en el MID al continuar; para reabrir un registro se requiere ?id=<Id del proveedor>.";
  guardando = false;
  envioIndeterminado = false;
  reconciliacionPendiente = false;
  hayCambiosPendientes = false;
  proveedorMidId?: number;
  terceroMidId?: number;
  respuestaPendienteReconciliacionMid?: RespuestaMid;
  private cuentaBancariaEditandoId?: number;
  private esEdicionProveedor = false;
  private cuentaBancariaRegistrada = false;
  private operacionContratoPendienteMid?: "datos-basicos" | "cuenta-bancaria";
  private datosBasicosEsperadosMid?: unknown;
  private cuentaBancariaEsperadaMid?: CuentaBancariaMidRequest;
  private proveedorPersistido?: ProveedorMidMaterializado;
  private datosConsultaMid?: ProveedorMidMaterializado;
  private ciudadRestauradaPendiente?: number;
  contactosMid: ContactoMid[] = [];
  cuentasBancariasMid: CuentaBancariaMid[] = [];
  documentosMid: DocumentoMid[] = [];
  private omisionesPendientes: string[] = [];
  private registroParcial = false;

  get reconciliacionContratoDisponible(): boolean {
    return this.operacionContratoPendienteMid !== undefined
      && (
        this.terceroMidId !== undefined
        || this.proveedorMidId !== undefined
      );
  }

  get procedenciaCodigo(): string | undefined {
    const id = this.formulario.get("procedencia")?.value;
    return this.catalogos?.procedencia.find(
      (opcion) => opcion.id === Number(id),
    )?.codigo;
  }

  get esProcedenciaNacional(): boolean {
    return (this.procedenciaCodigo ?? "").toUpperCase() === "NACIONAL";
  }

  get esDomicilioColombia(): boolean {
    return this.esPaisColombia(this.formulario.get("paisDomicilio")?.value);
  }

  get esOrigenColombia(): boolean {
    return this.esPaisColombia(this.formulario.get("paisOrigen")?.value);
  }

  private esPaisColombia(id: unknown): boolean {
    const pais = this.paises.find((opcion) => opcion.id === Number(id));
    return !!pais
      && pais.nombre
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase() === "colombia";
  }

  /** true cuando el MID confirmó el registro y debe mostrarse la constancia. */
  registroCompletado = false;
  /** Datos de la constancia; null mientras no se haya radicado. */
  resumenRadicacion: ResumenRadicacionProveedor | null = null;
  /** Identifica la constancia abierta con datos de ejemplo desde el paso 4. */
  esConstanciaEjemplo = false;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly catalogosService: RegistroPersonaJuridicaCatalogosService,
    private readonly catalogosPersonaNaturalService: RegistroPersonaNaturalCatalogosService,
    private readonly ubicacionesService: RegistroPersonaJuridicaUbicacionesService,
    private readonly gestionPersonasMidService: GestionPersonasMidService,
    readonly documentosRegistroService: DocumentosRegistroService,
    private readonly alertService: AlertService,
    private readonly userService: UserService,
    private readonly router: Router,
    private readonly destroyRef: DestroyRef,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  private catalogosCaracterizacionJuridica(): CatalogosCaracterizacionJuridica {
    const catalogos = this.catalogos;
    return {
      paises: this.paises,
      procedencia: catalogos?.procedencia ?? [],
      tipoConformacionLegal: catalogos?.tipoConformacionLegal ?? [],
      regimenContributivo: catalogos?.regimenContributivo ?? [],
      cargo: catalogos?.cargo ?? [],
      tipoDocumento: catalogos?.tipoDocumento ?? [],
      tipoVia: catalogos?.tipoVia ?? [],
      tipoInterior: catalogos?.tipoInterior ?? [],
      canalesContacto: catalogos?.canalesContacto ?? [],
    };
  }

  private normalizarTerceroConsulta(
    datos: ProveedorMidMaterializado,
  ): ProveedorMidMaterializado {
    const terceroId = Number(datos["TerceroId"]);
    const datosBasicos = datos["DatosBasicos"];
    const identificaciones = datos["DatosIdentificacion"];
    return {
      ...datos,
      TerceroId: Number.isSafeInteger(terceroId) && terceroId > 0
        ? terceroId
        : datos["TerceroId"],
      Tercero: {
        ...(typeof datosBasicos === "object" && datosBasicos !== null
          && !Array.isArray(datosBasicos)
          ? datosBasicos as Record<string, unknown>
          : {}),
        DatosIdentificacion: Array.isArray(identificaciones)
          ? identificaciones
          : [],
      },
    };
  }

  private aplicarConsultaPersonaJuridica(
    datos: ProveedorMidMaterializado,
  ): void {
    this.datosConsultaMid = datos;
    this.formulario.patchValue(
      mapearConsultaPersonaJuridicaMid(
        datos,
        this.catalogosCaracterizacionJuridica(),
      ),
      { emitEvent: false },
    );
    const departamento = this.formulario.get("departamento")?.value;
    const ciudad = this.formulario.get("ciudad")?.value;
    this.ciudadRestauradaPendiente =
      typeof ciudad === "number" ? ciudad : undefined;
    if (typeof departamento === "number") {
      this.cargarCiudades(
        departamento,
        typeof ciudad === "number" ? ciudad : undefined,
      );
    }
    if (this.paises.length > 0) {
      const paisDomicilio = this.formulario.get("paisDomicilio")?.value;
      const paisOrigen = this.formulario.get("paisOrigen")?.value;
      if (typeof paisDomicilio === "number") {
        this.cargarDepartamentosDePais(paisDomicilio, false);
      }
      if (typeof paisOrigen === "number") {
        this.cargarDepartamentosDePais(paisOrigen, true);
      }
      this.sincronizarValidadoresDireccion();
    }
  }

  private tipoContribuyenteConsulta(
    datos: ProveedorMidMaterializado,
  ): number | undefined {
    const datosBasicos = datos["DatosBasicos"];
    if (
      typeof datosBasicos !== "object"
      || datosBasicos === null
      || Array.isArray(datosBasicos)
    ) {
      return undefined;
    }
    const tipo = (datosBasicos as Record<string, unknown>)["TipoContribuyenteId"];
    if (typeof tipo === "number" && Number.isSafeInteger(tipo)) {
      return tipo;
    }
    if (
      typeof tipo === "object"
      && tipo !== null
      && !Array.isArray(tipo)
    ) {
      const id = (tipo as Record<string, unknown>)["Id"];
      return typeof id === "number" && Number.isSafeInteger(id) ? id : undefined;
    }
    return undefined;
  }

  private cargarContextoPersona(): void {
    if (this.route.snapshot.queryParamMap.get("id") !== null) {
      return;
    }
    this.guardando = true;
    this.estadoMensaje = "Resolviendo el TerceroId de la sesión";
    this.estadoDetalle =
      "Leyendo persona_id del core_mf y consultando el proveedor en el MID.";
    from(this.userService.getPersonaId())
      .pipe(
        switchMap((terceroId) => {
          if (!Number.isSafeInteger(terceroId) || terceroId <= 0) {
            throw new Error(
              "El core_mf no entregó un persona_id válido para el proveedor.",
            );
          }
          this.terceroMidId = terceroId;
          return this.gestionPersonasMidService.consultarPorTercero(terceroId);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (respuesta) => {
          this.guardando = false;
          if (!respuesta.Success || !respuesta.Data) {
            this.estadoMensaje = "No se pudo cargar la identidad de la sesión";
            this.estadoDetalle = respuesta.Message
              || "El MID no devolvió los datos del tercero.";
            return;
          }
          const terceroId = this.terceroMidId;
          if (
            terceroId === undefined
            || respuesta.Data.TerceroId !== terceroId
          ) {
            this.estadoMensaje = "El TerceroId de la sesión no coincide";
            this.estadoDetalle =
              "El MID devolvió un TerceroId distinto al persona_id del core_mf.";
            return;
          }
          const proveedor = respuesta.Data["Proveedor"];
          if (
            typeof proveedor === "object"
            && proveedor !== null
            && !Array.isArray(proveedor)
          ) {
            const validacion = validarProveedorActivoCompatibleMid(
              respuesta,
              terceroId,
              "JURIDICA",
            );
            if (!validacion.valido) {
              this.estadoMensaje = "No se pudo confirmar el proveedor activo";
              this.estadoDetalle = validacion.detalle;
              return;
            }
            this.proveedorMidId = validacion.proveedorId;
            this.proveedorPersistido =
              normalizarConsultaProveedorPorTerceroMid(respuesta.Data);
            const colecciones = mapearColeccionesConsultaProveedorMid(
              this.proveedorPersistido,
            );
            this.contactosMid = colecciones.contactos;
            this.cuentasBancariasMid = colecciones.cuentasBancarias;
            this.cuentaBancariaEditandoId =
              colecciones.cuentasBancarias.length === 1
                ? colecciones.cuentasBancarias[0]?.Id
                : undefined;
            this.documentosMid = colecciones.documentos;
            this.aplicarConsultaPersonaJuridica(this.proveedorPersistido);
            this.esEdicionProveedor = true;
            this.registroParcial = true;
            this.estadoMensaje = "Información de la sesión recuperada";
            this.estadoDetalle =
              `ProveedorId: ${this.proveedorMidId}. TerceroId: ${terceroId}.`;
            return;
          }
          const tipoContribuyente = this.tipoContribuyenteConsulta(respuesta.Data);
          if (
            tipoContribuyente !== undefined
            && tipoContribuyente !== environment.MID_TIPO_CONTRIBUYENTE_JURIDICA
          ) {
            this.estadoMensaje = "El TerceroId de la sesión no es una persona jurídica";
            this.estadoDetalle =
              "El core_mf entregó un tercero con otro tipo de contribuyente. No se modificó ningún registro.";
            return;
          }
          this.proveedorPersistido = this.normalizarTerceroConsulta(respuesta.Data);
          this.aplicarConsultaPersonaJuridica(this.proveedorPersistido);
          this.esEdicionProveedor = true;
          this.estadoMensaje = "Identidad de la sesión cargada";
          this.estadoDetalle =
            "El tercero existe, pero aún no tiene proveedor. Complete la caracterización para crearlo.";
        },
        error: (error: unknown) => {
          this.guardando = false;
          const resultado = resumirErrorMid(error, "consulta");
          this.estadoMensaje = "No se pudo leer la identidad de la sesión";
          this.estadoDetalle = `${resultado.detalle} No se envió ninguna escritura.`;
        },
      });
  }

  private reaplicarConsultaMid(): void {
    if (this.datosConsultaMid) {
      this.aplicarConsultaPersonaJuridica(this.datosConsultaMid);
    }
  }

  ngOnInit(): void {
    this.cargarProveedorPorIdDeRuta();
    this.cargarContextoPersona();
    this.cargarCatalogos();
    this.cargarCiiu();
    this.cargarDepartamentos();
    this.configurarDocumentos();
    this.formulario.get('departamento')?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => this.cargarCiudades(id));
    this.formulario.get('paisDomicilio')?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => {
        this.formulario.get('departamento')?.setValue(null, { emitEvent: false });
        this.formulario.get('ciudad')?.setValue(null, { emitEvent: false });
        this.sincronizarValidadoresDireccion();
        this.cargarDepartamentosDePais(Number(id), false);
      });
    this.formulario.get('paisOrigen')?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => {
        this.formulario.get('departamentoOrigen')?.setValue(null, { emitEvent: false });
        this.formulario.get('ciudadOrigen')?.setValue(null, { emitEvent: false });
        this.cargarDepartamentosDePais(Number(id), true);
      });
    this.formulario.get('departamentoOrigen')?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => this.cargarCiudadesOrigen(id));
    this.formulario.get('procedencia')?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.sincronizarProcedencia());
    this.formulario.get('ciudad')?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => {
        if (this.esProcedenciaNacional) {
          this.formulario.get('ciudadOrigen')?.setValue(id, { emitEvent: false });
        }
      });
    this.formulario.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.hayCambiosPendientes = true;
        if (!this.guardando) {
          this.estadoMensaje = "Hay cambios pendientes de guardar";
          this.estadoDetalle = "Los cambios se envían al MID al guardar el paso.";
        }
      });
  }

  private cargarProveedorPorIdDeRuta(): void {
    const valorId = this.route.snapshot.queryParamMap.get("id");
    if (valorId === null) {
      return;
    }
    const id = Number(valorId);
    if (!Number.isSafeInteger(id) || id <= 0) {
      this.envioIndeterminado = true;
      this.estadoMensaje = "No se pudo consultar el proveedor";
      this.estadoDetalle = "El parámetro de consulta id debe ser un entero positivo.";
      return;
    }

    this.proveedorMidId = id;
    this.esEdicionProveedor = true;
    this.formulario.get("nit")?.disable({ emitEvent: false });
    this.formulario.get("nitConfirmacion")?.disable({ emitEvent: false });
    this.guardando = true;
    this.estadoMensaje = "Consultando el proveedor en el MID";
    this.estadoDetalle = "Consultando el proveedor por su Id en el MID.";
    this.gestionPersonasMidService
      .consultarPorProveedor(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (respuesta) => {
          const resultado = resumirRespuestaMid(
            respuesta,
            [],
            "consulta",
          );
          if (
            !respuesta.Success
            || !respuesta.Data
          ) {
            this.guardando = false;
            this.envioIndeterminado = true;
            this.estadoMensaje = resultado.mensaje;
            this.estadoDetalle = resultado.detalle;
            return;
          }
          const terceroId = respuesta.Data["TerceroId"];
          if (
            typeof terceroId !== "number"
            || !Number.isSafeInteger(terceroId)
            || terceroId <= 0
          ) {
            this.guardando = false;
            this.envioIndeterminado = true;
            this.estadoMensaje = "No se pudo confirmar el TerceroId";
            this.estadoDetalle =
              "El MID no devolvió un TerceroId válido para el proveedor.";
            return;
          }
          this.terceroMidId = terceroId;
          try {
            const proveedorActivo = validarProveedorActivoCompatibleMid(
              respuesta,
              terceroId,
              "JURIDICA",
            );
            if (!proveedorActivo.valido) {
              this.guardando = false;
              this.envioIndeterminado = true;
              this.estadoMensaje = "No se pudo confirmar el proveedor activo";
              this.estadoDetalle = proveedorActivo.detalle;
              return;
            }
            if (proveedorActivo.proveedorId !== id) {
              this.guardando = false;
              this.envioIndeterminado = true;
              this.estadoMensaje = "ProveedorId y TerceroId no coinciden";
              this.estadoDetalle =
                `La consulta por TerceroId ${this.terceroMidId} devolvió ProveedorId ${proveedorActivo.proveedorId}, no ${id}. No se precargó el proveedor.`;
              return;
            }
            const proveedorPersistido =
              normalizarConsultaProveedorPorTerceroMid(respuesta.Data);
            const colecciones = mapearColeccionesConsultaProveedorMid(
              proveedorPersistido,
            );
            this.proveedorPersistido = proveedorPersistido;
            this.contactosMid = colecciones.contactos;
            this.cuentasBancariasMid = colecciones.cuentasBancarias;
            this.cuentaBancariaEditandoId =
              colecciones.cuentasBancarias.length === 1
                ? colecciones.cuentasBancarias[0]?.Id
                : undefined;
            this.documentosMid = colecciones.documentos;
            this.aplicarConsultaPersonaJuridica(proveedorPersistido);
            this.hayCambiosPendientes = false;
            this.registroParcial = true;
            this.estadoMensaje = "Información recuperada parcialmente";
            this.estadoDetalle = [
              `ProveedorId: ${id}. TerceroId: ${this.terceroMidId}.`,
              resultado.detalle,
              "Solo se reconstruyen los campos disponibles en el contrato de consulta.",
              "La identificación activa se resolvió por Activo=true y menor Id; sus valores permanecen inmutables en edición.",
            ].filter(Boolean).join(" ");
          } catch (error) {
            this.envioIndeterminado = true;
            this.estadoMensaje = "No se pudo reconstruir el proveedor";
            this.estadoDetalle =
              error instanceof Error ? error.message : "Error no identificado.";
          } finally {
            this.guardando = false;
          }
        },
        error: (error: unknown) => {
          this.guardando = false;
          this.envioIndeterminado = true;
          this.estadoMensaje = "No se pudo preparar el proveedor para editar";
          this.estadoDetalle = error instanceof Error
            ? error.message
            : "Error no identificado al consultar el CRUD de proveedores.";
        },
      });
  }

  private conservarProveedorActualEnRuta(id: number): void {
      if (this.route.snapshot.queryParamMap.get("id") === String(id)) {
        return;
      }
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { id },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
  }

  regresarARegistroInicial(): void {
    void this.router.navigateByUrl("/proveedores/registro-inicio-persona");
  }

  reintentarCargaDepartamentos(): void {
    this.cargarDepartamentos();
  }

  reintentarCatalogos(): void {
    this.cargarCatalogos();
    this.cargarCiiu();
  }

  /** Reintenta solo el catálogo CIIU desde el paso 4. */
  reintentarCiiu(): void {
    this.cargarCiiu();
  }

  reintentarCiudadesDomicilio(): void {
    this.cargarCiudades(
      this.formulario.get('departamento')?.value,
      this.ciudadRestauradaPendiente,
    );
  }

  private cargarDepartamentos(): void {
    const solicitud = ++this.solicitudDepartamentos;
    this.cargandoDepartamentos = true;
    this.errorDepartamentos = null;
    this.pais = null;
    this.departamentos = [];

    this.ubicacionesService.obtenerPaises()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (paises: OpcionLugar[]) => {
          if (solicitud !== this.solicitudDepartamentos) {
            return;
          }
          this.paises = paises;
          const colombia = paises.find(
            (opcion) =>
              opcion.nombre
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .trim()
                .toLowerCase() === "colombia",
          );
          this.pais = colombia ?? null;
          let paisDomicilio = this.formulario.get("paisDomicilio")?.value;
          let paisOrigen = this.formulario.get("paisOrigen")?.value;
          if (typeof paisDomicilio !== "number" && colombia) {
            this.formulario.get("paisDomicilio")?.setValue(colombia.id, {
              emitEvent: false,
            });
            paisDomicilio = colombia.id;
          }
          if (typeof paisOrigen !== "number" && colombia) {
            this.formulario.get("paisOrigen")?.setValue(colombia.id, {
              emitEvent: false,
            });
            paisOrigen = colombia.id;
          }
          this.cargandoDepartamentos = false;
          if (typeof paisDomicilio === "number") {
            this.cargarDepartamentosDePais(paisDomicilio, false);
          }
          if (typeof paisOrigen === "number") {
            this.cargarDepartamentosDePais(paisOrigen, true);
          }
          this.sincronizarValidadoresDireccion();
          this.cdr.detectChanges();
        },
        error: error => {
          if (solicitud !== this.solicitudDepartamentos) {
            return;
          }
          console.error('No fue posible cargar los países de Ubicaciones.', error);
          this.errorDepartamentos = 'No se pudieron cargar los países. Intente nuevamente.';
          this.cargandoDepartamentos = false;
          this.cdr.detectChanges();
        },
      });
  }

  private cargarDepartamentosDePais(paisId: number, origen: boolean): void {
    if (!Number.isSafeInteger(paisId) || paisId <= 0) {
      return;
    }
    const solicitud = origen
      ? ++this.solicitudDepartamentosOrigen
      : ++this.solicitudDepartamentos;
    if (origen) {
      this.cargandoDepartamentosOrigen = true;
      this.errorDepartamentosOrigen = null;
      this.departamentosOrigen = [];
    } else {
      this.cargandoDepartamentos = true;
      this.errorDepartamentos = null;
      this.departamentos = [];
    }
    this.ubicacionesService.obtenerDepartamentosDePais(paisId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (departamentos) => {
          if (origen) {
            if (solicitud !== this.solicitudDepartamentosOrigen) {
              return;
            }
            this.departamentosOrigen = departamentos;
            this.cargandoDepartamentosOrigen = false;
            const ciudadOrigen = this.formulario.get("ciudadOrigen")?.value;
            if (
              typeof ciudadOrigen === "number"
              && !this.formulario.get("departamentoOrigen")?.value
            ) {
              this.ubicacionesService
                .obtenerPadreDeLugar(ciudadOrigen, "D")
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe((padre) => {
                  if (padre === null) {
                    return;
                  }
                  this.formulario.get("departamentoOrigen")?.setValue(padre, {
                    emitEvent: false,
                  });
                  this.cargarCiudadesOrigen(padre);
                });
            }
          } else {
            if (solicitud !== this.solicitudDepartamentos) {
              return;
            }
            this.departamentos = departamentos;
            this.cargandoDepartamentos = false;
            const departamento = this.formulario.get("departamento")?.value;
            if (typeof departamento === "number" && this.departamentos.some((opcion) => opcion.id === departamento)) {
              this.cargarCiudades(departamento, this.ciudadRestauradaPendiente);
            }
          }
          this.cdr.detectChanges();
        },
        error: (error) => {
          console.error('No fue posible cargar los departamentos del país.', error);
          if (origen) {
            if (solicitud !== this.solicitudDepartamentosOrigen) {
              return;
            }
            this.errorDepartamentosOrigen = 'No se pudieron cargar los departamentos del país de origen.';
            this.cargandoDepartamentosOrigen = false;
          } else {
            if (solicitud !== this.solicitudDepartamentos) {
              return;
            }
            this.errorDepartamentos = 'No se pudieron cargar los departamentos del país de domicilio.';
            this.cargandoDepartamentos = false;
          }
          this.cdr.detectChanges();
        },
      });
  }

  private cargarCiudadesOrigen(idDepartamento: unknown): void {
    const solicitud = ++this.solicitudCiudadesOrigen;
    const control = this.formulario.get("ciudadOrigen");
    control?.setValue(null, { emitEvent: false });
    this.ciudadesOrigen = [];
    this.cargandoCiudadesOrigen = false;
    this.errorCiudadesOrigen = null;
    const departamento = this.departamentosOrigen.find(
      (opcion) => opcion.id === Number(idDepartamento),
    );
    if (!departamento) {
      return;
    }
    this.cargandoCiudadesOrigen = true;
    this.ubicacionesService.obtenerCiudades(departamento)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ciudades) => {
          if (solicitud !== this.solicitudCiudadesOrigen) {
            return;
          }
          this.ciudadesOrigen = ciudades;
          this.cargandoCiudadesOrigen = false;
          this.cdr.detectChanges();
        },
        error: (error) => {
          if (solicitud !== this.solicitudCiudadesOrigen) {
            return;
          }
          console.error('No fue posible cargar las ciudades del país de origen.', error);
          this.errorCiudadesOrigen = 'No se pudieron cargar las ciudades del país de origen.';
          this.cargandoCiudadesOrigen = false;
          this.cdr.detectChanges();
        },
      });
  }

  private cargarCatalogos(): void {
    this.suscripcionCatalogos?.unsubscribe();
    this.cargandoCatalogos = true;
    this.errorCatalogos = null;
    this.catalogosSinRegistros = false;
    this.catalogos = null;
    const fallosUbicaciones: string[] = [];
    const aOpcionesCatalogo = map((lugares: { id: number; nombre: string }[]) =>
      lugares.map(lugar => ({ id: lugar.id, nombre: lugar.nombre })),
    );
    this.suscripcionCatalogos = forkJoin({
      catalogos: this.catalogosService.obtenerCatalogos(),
      tipoDocumento: this.catalogosPersonaNaturalService.obtenerTiposDocumento(),
      tipoVia: this.ubicacionesService.obtenerTiposVia().pipe(
        aOpcionesCatalogo,
        catchError(error => {
          console.error('No fue posible cargar los tipos de vía de Ubicaciones.', error);
          fallosUbicaciones.push('tipos de vía');
          return of([]);
        }),
      ),
      tipoInterior: this.ubicacionesService.obtenerTiposInterior().pipe(
        aOpcionesCatalogo,
        catchError(error => {
          console.error('No fue posible cargar los tipos de interior de Ubicaciones.', error);
          fallosUbicaciones.push('tipos de interior');
          return of([]);
        }),
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ catalogos, tipoDocumento, tipoVia, tipoInterior }) => {
          this.catalogos = {
            ...catalogos,
            tipoDocumento,
            tipoVia,
            tipoInterior,
            actividadEconomicaCiiu: [],
          };
          this.errorCatalogos = fallosUbicaciones.length
            ? `No fue posible cargar los catálogos de Ubicaciones: ${fallosUbicaciones.join(' y ')}.`
            : null;
          const codigosDocumentoRepresentante = new Set(["CC", "CE", "PAS"]);
          this.catalogosSinRegistros = [
            catalogos.procedencia,
            tipoDocumento.filter(opcion =>
              codigosDocumentoRepresentante.has(opcion.codigo?.toUpperCase() ?? ""),
            ),
            catalogos.regimenContributivo,
            catalogos.tipoConformacion,
            tipoVia,
            tipoInterior,
            catalogos.cargo,
            catalogos.entidadesBancarias,
            catalogos.tiposCuentaBancaria,
            catalogos.canalesContacto,
            catalogos.tipoConformacionLegal,
          ].some(opciones => opciones.length === 0);
          this.reaplicarConsultaMid();
          this.cargandoCatalogos = false;
          this.cdr.detectChanges();
        },
        error: error => {
          console.error('No fue posible cargar los catálogos de Persona Jurídica.', error);
          const detalle = error instanceof Error
            ? error.message
            : 'Verifique su conexión e intente nuevamente.';
          this.errorCatalogos = `No se pudieron cargar uno o más catálogos. ${detalle}`;
          this.catalogosSinRegistros = false;
          this.cargandoCatalogos = false;
          this.cdr.detectChanges();
        },
      });
  }

  /**
   * Carga el CIIU por separado del resto de catálogos.
   *
   * Es el catálogo más extenso; si se cargara dentro del `forkJoin` general,
   * un timeout o una respuesta lenta dejaría el paso 4 en "Cargando..."
   * aunque el resto del formulario ya estuviera listo.
   */
  private cargarCiiu(): void {
    if (this.cargandoCiiu) {
      return;
    }
    this.cargandoCiiu = true;
    this.errorCiiu = null;
    this.catalogoCiiu = [];
    console.info('[CIIU] Carga del catálogo iniciada.');

    this.catalogosService
      .obtenerCatalogoCiiu()
      .pipe(
        timeout(60000),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (catalogo) => {
          this.catalogoCiiu = catalogo;
          this.cargandoCiiu = false;
          // La respuesta puede llegar fuera del ciclo de detección de Angular.
          this.cdr.detectChanges();
          console.info(
            `[CIIU] Catálogo cargado: ${catalogo.length} actividades.`,
          );
        },
        error: (error: unknown) => {
          this.cargandoCiiu = false;
          const esTimeout =
            error instanceof Error && error.name === 'TimeoutError';
          this.errorCiiu = esTimeout
            ? 'El catálogo de actividades económicas CIIU tardó demasiado en responder. Intente nuevamente.'
            : 'No fue posible cargar el catálogo de actividades económicas CIIU. Intente nuevamente.';
          this.cdr.detectChanges();
          console.error('[CIIU] Error al cargar el catálogo:', error);
        },
      });
  }

  private cargarCiudades(
    idDepartamento: unknown,
    ciudadRestaurada?: number,
  ): void {
    const solicitud = ++this.solicitudCiudadesDomicilio;
    const departamentoControl = this.formulario.get('departamento');
    const ciudadControl = this.formulario.get('ciudad');

    ciudadControl?.setValue(null, { emitEvent: false });
    ciudadControl?.disable({ emitEvent: false });
    this.ciudadesDomicilio = [];
    this.cargandoCiudadesDomicilio = false;
    this.errorCiudadesDomicilio = null;

    if (typeof idDepartamento !== 'number' || !Number.isInteger(idDepartamento)) {
      return;
    }
    const departamento = this.departamentos.find(opcion => opcion.id === idDepartamento);
    if (!departamento) {
      return;
    }

    this.cargandoCiudadesDomicilio = true;

    // La caché del servicio reemite de forma síncrona; observeOn evita mutar
    // ciudades durante el mismo ciclo de detección de cambios (NG0100).
    this.ubicacionesService.obtenerCiudades(departamento)
      .pipe(observeOn(asapScheduler), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ciudades => {
          if (
            solicitud !== this.solicitudCiudadesDomicilio
            || departamentoControl?.value !== departamento.id
          ) {
            return;
          }
          this.ciudadesDomicilio = ciudades;
          this.cargandoCiudadesDomicilio = false;
          ciudadControl?.enable({ emitEvent: false });
          if (
            typeof ciudadRestaurada === "number"
            && ciudades.some((ciudad) => ciudad.id === ciudadRestaurada)
          ) {
            ciudadControl?.setValue(ciudadRestaurada, { emitEvent: false });
            this.ciudadRestauradaPendiente = undefined;
          }
          this.cdr.detectChanges();
        },
        error: error => {
          if (
            solicitud !== this.solicitudCiudadesDomicilio
            || departamentoControl?.value !== departamento.id
          ) {
            return;
          }
          console.error(
            `No fue posible cargar las ciudades del departamento "${departamento.nombre}" (Id ${departamento.id}).`,
            error,
          );
          this.errorCiudadesDomicilio = 'No se pudieron cargar las ciudades. Intente nuevamente.';
          this.cargandoCiudadesDomicilio = false;
          this.cdr.detectChanges();
        },
      });
  }

  // Los controles de ciudad deshabilitados se omiten en Angular, por lo que se validan explícitamente.
  // Las listas se vacían al cambiar el departamento y solo se llenan para el departamento vigente.
  private ciudadValida(): boolean {
    if (!this.esDomicilioColombia) {
      return true;
    }
    const idDepartamento = this.formulario.get('departamento')?.value;
    const idCiudad = this.formulario.get('ciudad')?.value;

    return !this.cargandoCiudadesDomicilio
      && !this.errorCiudadesDomicilio
      && typeof idDepartamento === 'number'
      && this.departamentos.some(opcion => opcion.id === idDepartamento)
      && typeof idCiudad === 'number'
      && this.ciudadesDomicilio.some(ciudad => ciudad.id === idCiudad);
  }

  private sincronizarProcedencia(): void {
    const colombia = this.pais?.id;
    if (this.esProcedenciaNacional) {
      if (typeof colombia === "number") {
        this.formulario.get("paisOrigen")?.setValue(colombia, { emitEvent: false });
        this.formulario.get("paisDomicilio")?.setValue(colombia, { emitEvent: false });
      }
      this.formulario.get("departamentoOrigen")?.setValue(
        this.formulario.get("departamento")?.value ?? null,
        { emitEvent: false },
      );
      this.formulario.get("ciudadOrigen")?.setValue(
        this.formulario.get("ciudad")?.value ?? null,
        { emitEvent: false },
      );
    } else if (
      this.procedenciaCodigo?.toUpperCase() === "EX_CON_SUCURSAL"
      && typeof colombia === "number"
    ) {
      this.formulario.get("paisDomicilio")?.setValue(colombia, { emitEvent: false });
    }
    this.sincronizarValidadoresDireccion();
  }

  private sincronizarValidadoresDireccion(): void {
    if (!this.paises.length) {
      return;
    }
    const colombia = this.esDomicilioColombia;
    for (const control of [
      "departamento",
      "tipoVia",
      "detalleVia",
      "numeroCruce",
      "placaPuerta",
    ]) {
      this.aplicarRequerido(control, colombia);
    }
    this.aplicarRequerido("direccionExterior", !colombia);
  }

  private aplicarRequerido(campo: string, requerido: boolean): void {
    const control = this.formulario.get(campo);
    if (!control) {
      return;
    }
    control.removeValidators(Validators.required);
    if (requerido) {
      control.addValidators(Validators.required);
    } else if (control.value !== "" && control.value !== null) {
      control.setValue("", { emitEvent: false });
    }
    control.updateValueAndValidity({ emitEvent: false });
  }

  pasos: PasoStepperVisual[] = [
    { numero: 1, icono: "person", nombre: "Datos Societarios y Representación" },
    { numero: 2, icono: "account_balance", nombre: "Información Financiera" },
    { numero: 3, icono: "description", nombre: "Documentos, RUES y RUP" },
    { numero: 4, icono: "assignment", nombre: "Actividad y Declaración" },
  ];

  /** El último paso se muestra con sello de verificación y "Éxito". */
  readonly pasosStepperExito = this.pasos.map((paso) =>
    paso.numero === this.pasos.length
      ? { ...paso, icono: "verified", subtitulo: "Éxito" }
      : paso,
  );

  finalizar() {
    if (this.guardando) {
      return;
    }
    if (this.operacionContratoPendienteMid) {
      this.reconciliarOperacionContratoMid(false);
      return;
    }
    if (this.envioIndeterminado) {
      return;
    }
    if (this.documentosRegistroService.estaCargandoExistentes()) {
      this.estadoMensaje = "Cargando documentos";
      this.estadoDetalle = "Espera a que se recuperen los documentos del proveedor.";
      return;
    }
    if (this.documentosRegistroService.hayPendientes()) {
      const conError = this.documentosRegistroService.documentosConError();
      this.estadoMensaje = "Hay documentos pendientes";
      this.estadoDetalle = conError.length
        ? "Reintenta o quita los documentos con error antes de finalizar el registro."
        : "Espera a que terminen las cargas de documentos antes de finalizar.";
      return;
    }
    const ciudadesValidas = this.ciudadValida();
    if (!this.validarFormulario() || !ciudadesValidas || this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      this.estadoMensaje = "Revise los campos obligatorios del registro";
      this.estadoDetalle =
        "No se envió la radicación porque el formulario tiene campos inválidos o la ciudad de domicilio no está confirmada.";
      return;
    }

    this.guardarPasoActual(false);
  }

  private guardarActividadDeclaracionJuridicaMid(): void {
    const terceroId = this.terceroMidId;
    if (terceroId === undefined) {
      this.estadoMensaje = "No se puede guardar la actividad";
      this.estadoDetalle =
        "No se dispone de un TerceroId de la sesión. No se envió la actividad.";
      return;
    }
    let payload;
    try {
      payload = mapearCaracterizacionJuridicaMid(
        this.formulario.getRawValue(),
        this.catalogosCaracterizacionJuridica(),
        "paso4",
        terceroId,
        this.proveedorPersistido,
      );
    } catch (error) {
      const resultado = resumirErrorContratoMid(error, "actualizacion");
      this.estadoMensaje = resultado.mensaje;
      this.estadoDetalle = resultado.detalle;
      return;
    }
    this.guardando = true;
    this.estadoMensaje = "Guardando actividad y declaración";
    this.estadoDetalle = "Enviando el paso 4 al MID.";
    this.gestionPersonasMidService
      .actualizarCaracterizacionJuridica(terceroId, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (respuesta) => {
          this.guardando = false;
          const resultado = resumirRespuestaContratoMid(
            respuesta,
            "actualizacion",
            false,
          );
          this.proveedorMidId = resultado.proveedorId ?? this.proveedorMidId;
          if (this.proveedorMidId !== undefined) {
            this.conservarProveedorActualEnRuta(this.proveedorMidId);
          }
          if (resultado.tipo === "rejected" || resultado.tipo === "error") {
            this.estadoMensaje = resultado.mensaje;
            this.estadoDetalle = resultado.detalle;
            return;
          }
          if (resultado.tipo === "indeterminate") {
            this.envioIndeterminado = true;
            this.estadoMensaje = resultado.mensaje;
            this.estadoDetalle = resultado.detalle;
            return;
          }
          this.registroParcial = this.registroParcial
            || resultado.tipo === "partial";
          this.hayCambiosPendientes = false;
          this.estadoMensaje = "Registro enviado al MID";
          this.estadoDetalle = resultado.detalle;
          this.refrescarProveedorPersistido(terceroId);
          void this.persistirDocumentosYContinuar(resultado);
        },
        error: (error: unknown) => {
          this.guardando = false;
          const resultado = resumirErrorContratoMid(error, "actualizacion");
          this.estadoMensaje = resultado.mensaje;
          this.estadoDetalle = resultado.detalle;
          this.envioIndeterminado = resultado.tipo === "indeterminate";
        },
      });
  }

  private guardarPasoActual(avanzar: boolean): void {
    if (this.operacionContratoPendienteMid) {
      this.reconciliarOperacionContratoMid(avanzar);
      return;
    }
    if (this.envioIndeterminado) {
      this.estadoMensaje = "La operación sigue sin confirmación";
      this.estadoDetalle =
        "No se repetirá la escritura mientras no exista un identificador consultable en el MID.";
      return;
    }
    if (this.pasoActual === 1) {
      this.guardarDatosBasicosMid(avanzar);
      return;
    }
    if (this.pasoActual === 2) {
      this.guardarCuentaBancariaMid(avanzar);
      return;
    }
    if (this.reconciliacionPendiente && this.proveedorMidId) {
      this.reconciliarProveedor(
        this.proveedorMidId,
        avanzar,
        this.omisionesPendientes,
      );
      return;
    }

    if (this.pasoActual === 3) {
      void this.guardarPasoDocumentos(avanzar);
      return;
    }

    if (this.pasoActual === 4) {
      this.guardarActividadDeclaracionJuridicaMid();
      return;
    }

    if (this.pasoActual > 4) {
      this.estadoMensaje = "Paso pendiente de integración";
      this.estadoDetalle =
        "Este paso no corresponde a Datos básicos, Cuenta bancaria ni Actividad y Declaración.";
      this.hayCambiosPendientes = true;
      return;
    }
  }

  private async guardarPasoDocumentos(avanzar: boolean): Promise<void> {
    if (this.documentosRegistroService.estaCargandoExistentes()) {
      this.estadoMensaje = "Cargando documentos";
      this.estadoDetalle = "Espera a que se recuperen los documentos del proveedor.";
      return;
    }

    if (this.documentosRegistroService.hayPendientes()) {
      const conError = this.documentosRegistroService.documentosConError();
      this.estadoMensaje = "Hay documentos pendientes";
      this.estadoDetalle = conError.length
        ? "Reintenta o quita los documentos con error antes de continuar."
        : "Espera a que terminen las cargas de documentos antes de continuar.";
      return;
    }

    if (this.proveedorMidId === undefined) {
      this.estadoMensaje = "No se puede asociar los documentos";
      this.estadoDetalle =
        "Guarda los datos básicos del proveedor antes de cargar los soportes documentales.";
      return;
    }

    this.guardando = true;
    this.estadoMensaje = "Guardando los documentos";
    this.estadoDetalle = "Asociando los soportes al proveedor.";

    try {
      const persistencia = await this.documentosRegistroService.persistir(
        this.proveedorMidId,
      );

      if (persistencia.errores.length > 0) {
        this.estadoMensaje = "No se pudieron asociar los documentos";
        this.estadoDetalle = persistencia.errores.join(" ");
        this.alertService.showAlert(
          "Documentos pendientes",
          `No se pudieron asociar ${persistencia.errores.length} documento(s): ${persistencia.errores.join(" ")}`,
        );
        return;
      }

      this.hayCambiosPendientes = false;
      this.estadoMensaje = "Documentos registrados";
      this.estadoDetalle = "Las referencias quedaron asociadas al proveedor.";
      if (avanzar) {
        this.pasoActual++;
        this.cdr.detectChanges();
      }
    } catch (error) {
      console.error("No se pudieron persistir los documentos:", error);
      this.estadoMensaje = "No se pudieron asociar los documentos";
      this.estadoDetalle =
        "El gestor documental no confirmó las referencias. Intenta nuevamente.";
    } finally {
      this.guardando = false;
    }
  }

  private guardarDatosBasicosMid(avanzar: boolean): void {
    if (this.terceroMidId === undefined) {
      this.estadoMensaje = "No se pudo resolver el TerceroId de la sesión";
      this.estadoDetalle =
        "El core_mf no entregó persona_id. No se creó un tercero nuevo.";
      return;
    }
    let solicitudDominio1: Observable<RespuestaMid>;
    let operacion: "registro" | "actualizacion";
    try {
      if (this.terceroMidId !== undefined) {
        if (!this.proveedorPersistido) {
          throw new Error(
            "No se ejecutará el PUT sin recuperar la identificación original.",
          );
        }
        const payload = mapearActualizacionDatosBasicosJuridicaMid(
          this.formulario.getRawValue(),
          this.proveedorPersistido,
        );
        solicitudDominio1 = this.gestionPersonasMidService.actualizarDatosBasicosJuridica(
          this.terceroMidId,
          payload,
        );
        this.datosBasicosEsperadosMid = payload;
        operacion = "actualizacion";
      } else {
        const payload = mapearDatosBasicosJuridicaMid(
          this.formulario.getRawValue(),
        );
        solicitudDominio1 = this.gestionPersonasMidService.registrarDatosBasicosJuridica(
          payload,
        );
        this.datosBasicosEsperadosMid = payload;
        operacion = "registro";
      }
    } catch (error) {
      const resultado = resumirErrorContratoMid(error, "registro");
      this.estadoMensaje = resultado.mensaje;
      this.estadoDetalle = resultado.detalle;
      return;
    }

    const catalogos = this.catalogosCaracterizacionJuridica();
    const formulario = this.formulario.getRawValue();
    const solicitud = solicitudDominio1.pipe(
      switchMap((respuestaDominio1) => {
        const terceroId = respuestaDominio1.Data?.TerceroId;
        if (
          typeof terceroId !== "number"
          || !Number.isSafeInteger(terceroId)
          || terceroId <= 0
        ) {
          throw new Error(
            "El dominio 1 no devolvió un TerceroId válido para la caracterización.",
          );
        }
        this.terceroMidId = terceroId;
        if (respuestaDominio1.Status === "206") {
          this.registroParcial = true;
        }
        const payload = mapearCaracterizacionJuridicaMid(
          formulario,
          catalogos,
          "paso1",
          terceroId,
          this.proveedorPersistido,
        );
        operacion = this.proveedorMidId !== undefined
          ? "actualizacion"
          : "registro";
        return this.proveedorMidId !== undefined
          ? this.gestionPersonasMidService.actualizarCaracterizacionJuridica(
            terceroId,
            payload,
          )
          : this.gestionPersonasMidService.registrarCaracterizacionJuridica(
            payload,
          );
      }),
    );
    this.enviarNucleoMid(solicitud, operacion, avanzar, 2);
  }

  private cargarProveedorPersistidoParaActualizacion(avanzar: boolean): void {
    const terceroId = this.terceroMidId;
    if (terceroId === undefined) {
      this.estadoMensaje = "No se puede actualizar el proveedor";
      this.estadoDetalle =
        "No se dispone de un TerceroId confirmado para recuperar el registro.";
      return;
    }

    this.guardando = true;
    this.estadoMensaje = "Recuperando el proveedor para actualizar";
    this.estadoDetalle =
      "Consultando la identificación persistida antes de preparar el PUT.";
    this.gestionPersonasMidService
      .consultarPorTercero(terceroId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (respuesta) => {
          const validacion = validarProveedorActivoCompatibleMid(
            respuesta,
            terceroId,
            "JURIDICA",
          );
          if (!validacion.valido) {
            this.guardando = false;
            this.estadoMensaje = "No se puede actualizar el proveedor";
            this.estadoDetalle =
              `${validacion.detalle} No se envió ninguna escritura.`;
            return;
          }
          if (
            this.proveedorMidId !== undefined
            && validacion.proveedorId !== this.proveedorMidId
          ) {
            this.guardando = false;
            this.estadoMensaje = "Los identificadores del proveedor no coinciden";
            this.estadoDetalle =
              `La consulta devolvió ProveedorId ${validacion.proveedorId}, distinto del ProveedorId confirmado ${this.proveedorMidId}. No se envió ninguna escritura.`;
            return;
          }
          if (!respuesta.Data || respuesta.Data.TerceroId !== terceroId) {
            this.guardando = false;
            this.estadoMensaje = "No se puede actualizar el proveedor";
            this.estadoDetalle =
              "La consulta no devolvió el mismo TerceroId. No se envió ninguna escritura.";
            return;
          }
          try {
            this.proveedorPersistido =
              normalizarConsultaProveedorPorTerceroMid(respuesta.Data);
          } catch (error) {
            this.guardando = false;
            this.estadoMensaje = "No se pudo recuperar el proveedor";
            this.estadoDetalle = error instanceof Error
              ? `${error.message} No se envió ninguna escritura.`
              : "La consulta no cumple el contrato. No se envió ninguna escritura.";
            return;
          }

          this.proveedorMidId = validacion.proveedorId;
          this.conservarProveedorActualEnRuta(validacion.proveedorId);
          this.guardando = false;
          this.guardarDatosBasicosMid(avanzar);
        },
        error: (error: unknown) => {
          const resultado = resumirErrorMid(error, "consulta");
          this.guardando = false;
          this.estadoMensaje = "No se pudo recuperar el proveedor";
          this.estadoDetalle =
            `${resultado.detalle} No se envió ninguna escritura.`;
        },
      });
  }

  private guardarCuentaBancariaMid(avanzar: boolean): void {
    const terceroId = this.terceroMidId;
    if (terceroId === undefined) {
      this.estadoMensaje = "No se puede guardar la cuenta bancaria";
      this.estadoDetalle =
        "Primero registre o resuelva los datos básicos para obtener el TerceroId.";
      return;
    }
    const proveedorIdConocido = this.proveedorMidId;
    this.guardando = true;
    this.estadoMensaje = "Verificando el proveedor en el MID";
    this.estadoDetalle = "Consultando estado y cuentas bancarias activas.";
    this.gestionPersonasMidService
      .consultarPorTercero(terceroId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (respuesta) => {
          const validacion = validarProveedorActivoCompatibleMid(
            respuesta,
            terceroId,
            "JURIDICA",
          );
          if (!validacion.valido) {
            this.guardando = false;
            this.estadoMensaje = "Datos básicos guardados; cuenta bancaria pendiente";
            this.estadoDetalle =
              `${validacion.detalle} Los datos básicos permanecen registrados. No se envió ninguna operación bancaria.`;
            return;
          }
          if (
            proveedorIdConocido !== undefined
            && validacion.proveedorId !== proveedorIdConocido
          ) {
            this.guardando = false;
            this.estadoMensaje = "Datos básicos guardados; cuenta bancaria pendiente";
            this.estadoDetalle =
              `El ProveedorId seleccionado (${proveedorIdConocido}) no coincide con el asociado al TerceroId ${terceroId} (${validacion.proveedorId}). Los datos básicos permanecen registrados. No se envió ninguna operación bancaria.`;
            return;
          }
          this.proveedorMidId = validacion.proveedorId;
          this.conservarProveedorActualEnRuta(validacion.proveedorId);

          const datos = respuesta.Data;
          const cuentasOriginales = datos?.["CuentaBancaria"];
          if (!datos || !Array.isArray(cuentasOriginales)) {
            this.guardando = false;
            this.estadoMensaje = "No se puede determinar el estado de las cuentas";
            this.estadoDetalle =
              "La consulta del MID no confirmó una lista completa de cuentas bancarias. No se envió ninguna operación.";
            return;
          }
          let cuentas: CuentaBancariaMid[];
          try {
            cuentas =
              mapearColeccionesConsultaProveedorMid(datos).cuentasBancarias;
          } catch (error) {
            this.guardando = false;
            this.estadoMensaje = "No se puede determinar el estado de las cuentas";
            this.estadoDetalle = error instanceof Error
              ? `${error.message} No se envió ninguna operación bancaria.`
              : "La lista de cuentas del MID no cumple el contrato. No se envió ninguna operación bancaria.";
            return;
          }
          this.cuentasBancariasMid = cuentas;

          let operacion: "registro" | "actualizacion" =
            this.esEdicionProveedor || this.cuentaBancariaRegistrada
              ? "actualizacion"
              : "registro";
          try {
            const tipoConformacionValor =
              this.formulario.get("tipoConformacion")?.value;
            let codigoTipoConformacion: string | undefined;
            if (
              tipoConformacionValor !== null
              && tipoConformacionValor !== undefined
              && tipoConformacionValor !== ""
            ) {
              const tipoConformacionId = Number(tipoConformacionValor);
              codigoTipoConformacion = this.catalogos?.tipoConformacion.find(
                (opcion) => opcion.id === tipoConformacionId,
              )?.codigo;
              if (!codigoTipoConformacion) {
                throw new Error("El catálogo no proporcionó el código de tipo de conformación.");
              }
            }
            const cuentaUnica = cuentas.length === 1 ? cuentas[0]?.Id : undefined;
            const cuentaIdForzada = this.cuentaBancariaEditandoId ?? cuentaUnica;
            const payload = mapearCuentaBancariaJuridicaMid(
              this.formulario.getRawValue(),
              terceroId,
              codigoTipoConformacion,
              cuentaIdForzada,
            );
            const cuentaEsperada = payload.CuentaBancaria[0];
            if (!cuentaEsperada) {
              throw new Error("No se construyó la cuenta bancaria del payload.");
            }
            const coincidencias = cuentas
              .map((cuenta, indice) => {
                const cuentaOriginal = cuentasOriginales[indice];
                const activo =
                  typeof cuentaOriginal === "object"
                    && cuentaOriginal !== null
                    && !Array.isArray(cuentaOriginal)
                    ? (cuentaOriginal as Record<string, unknown>)["Activo"]
                    : undefined;
                return { cuenta, activo };
              })
              .filter(({ cuenta }) =>
                cuenta.EntidadBancariaId === cuentaEsperada.EntidadBancariaId
                && cuenta.TipoCuentaId === cuentaEsperada.TipoCuentaId
                && cuenta.NumeroCuenta === cuentaEsperada.NumeroCuenta
              );

            if (coincidencias.length > 1) {
              this.guardando = false;
              this.estadoMensaje = "No se puede seleccionar la cuenta bancaria";
              this.estadoDetalle =
                "Hay varias cuentas del proveedor con la misma entidad, tipo y número. No se envió ninguna operación.";
              return;
            }
            if (coincidencias.length === 1) {
              const coincidencia = coincidencias[0];
              if (!coincidencia) {
                throw new Error("No se pudo recuperar la cuenta coincidente.");
              }
              if (coincidencia.activo !== true) {
                this.guardando = false;
                this.estadoMensaje = coincidencia.activo === false
                  ? "La cuenta bancaria coincidente está inactiva"
                  : "No se puede confirmar el estado de la cuenta bancaria";
                this.estadoDetalle = coincidencia.activo === false
                  ? "El contrato no permite actualizar ni reutilizar una cuenta inactiva. No se envió ninguna operación."
                  : "La consulta no confirmó Activo=true para la cuenta coincidente. No se envió ninguna operación.";
                return;
              }
              if (coincidencia.cuenta.Id === undefined) {
                this.guardando = false;
                this.estadoMensaje = "No se puede actualizar la cuenta bancaria";
                this.estadoDetalle =
                  "La cuenta coincidente no tiene un ID válido. No se envió el PUT.";
                return;
              }
              operacion = "actualizacion";
              cuentaEsperada.Id = coincidencia.cuenta.Id;
              this.cuentaBancariaEditandoId = coincidencia.cuenta.Id;
            } else {
              operacion = "registro";
              this.cuentaBancariaEditandoId = undefined;
            }

            if (cuentaIdForzada !== undefined) {
              cuentaEsperada.Id = cuentaIdForzada;
              operacion = "actualizacion";
              this.cuentaBancariaEditandoId = cuentaIdForzada;
            }

            const solicitud = operacion === "actualizacion"
              ? this.gestionPersonasMidService.actualizarCuentaBancaria(
                terceroId,
                payload,
              )
              : this.gestionPersonasMidService.registrarCuentaBancaria(payload);
            this.cuentaBancariaEsperadaMid = payload;
            this.enviarNucleoMid(solicitud, operacion, avanzar, 3);
          } catch (error) {
            this.guardando = false;
            const resultado = resumirErrorContratoMid(error, operacion);
            this.estadoMensaje = resultado.mensaje;
            this.estadoDetalle = resultado.detalle;
          }
        },
        error: (error: unknown) => {
          const resultado = resumirErrorMid(error, "consulta");
          this.guardando = false;
          this.estadoMensaje = "Datos básicos guardados; cuenta bancaria pendiente";
          this.estadoDetalle =
            `${resultado.detalle} No se envió ninguna operación bancaria.`;
        },
      });
  }

  private enviarNucleoMid(
    solicitud: Observable<RespuestaMid>,
    operacion: "registro" | "actualizacion",
    avanzar: boolean,
    siguientePaso: number,
  ): void {
    this.guardando = true;
    this.estadoMensaje = "Enviando la operación al MID";
    this.estadoDetalle = "Esperando confirmación del servicio.";
    solicitud.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (respuesta) => {
        /*
         * Solo la operación del paso 2 crea/actualiza la cuenta bancaria.
         * El paso 1 (siguientePaso=2) no debe exigir CuentaBancaria.Id.
         */
        const resultado = resumirRespuestaContratoMid(
          respuesta,
          operacion,
          siguientePaso >= 3,
        );
        this.guardando = false;
        if (resultado.tipo !== "success") {
          const pendiente =
            resultado.tipo === "indeterminate" || resultado.tipo === "partial";
          this.operacionContratoPendienteMid = pendiente
            ? siguientePaso === 2 ? "datos-basicos" : "cuenta-bancaria"
            : undefined;
          this.conservarRespuestaPendienteReconciliacionMid(resultado);
          this.envioIndeterminado = pendiente;
          this.estadoMensaje = resultado.mensaje;
          this.estadoDetalle = resultado.detalle;
          if (pendiente) {
            this.reconciliacionPendiente =
              this.reconciliacionContratoDisponible;
            this.estadoDetalle += this.reconciliacionContratoDisponible
              ? " Pulse Continuar para consultar el estado antes de cualquier nuevo envío."
              : " No se recibió un TerceroId consultable; no se repetirá la escritura.";
          } else {
            this.reconciliacionPendiente = false;
            this.respuestaPendienteReconciliacionMid = undefined;
            this.datosBasicosEsperadosMid = undefined;
            this.cuentaBancariaEsperadaMid = undefined;
          }
          return;
        }
        this.terceroMidId = resultado.terceroId;
        if (resultado.proveedorId !== undefined) {
          this.proveedorMidId = resultado.proveedorId;
          this.conservarProveedorActualEnRuta(resultado.proveedorId);
        }
        if (
          resultado.terceroId !== undefined
          && resultado.proveedorId !== undefined
        ) {
          this.refrescarProveedorPersistido(resultado.terceroId);
        }
        if (siguientePaso === 2 && operacion === "registro") {
          this.esEdicionProveedor = true;
          this.formulario.get("nit")?.disable({ emitEvent: false });
          this.formulario.get("nitConfirmacion")?.disable({ emitEvent: false });
        }
        this.respuestaPendienteReconciliacionMid = undefined;
        if (resultado.cuentaBancariaId !== undefined) {
          this.cuentaBancariaEditandoId = resultado.cuentaBancariaId;
        }
        if (siguientePaso === 3) {
          this.cuentaBancariaRegistrada = true;
        }
        this.operacionContratoPendienteMid = undefined;
        this.reconciliacionPendiente = false;
        this.datosBasicosEsperadosMid = undefined;
        this.cuentaBancariaEsperadaMid = undefined;
        this.envioIndeterminado = false;
        this.hayCambiosPendientes = false;
        this.estadoMensaje = "Operación confirmada por el MID";
        this.estadoDetalle = resultado.detalle;
        if (avanzar) {
          this.pasoActual = siguientePaso;
          this.cdr.detectChanges();
        }
      },
      error: (error: unknown) => {
        const resultado = resumirErrorContratoMid(error, operacion);
        this.guardando = false;
        const pendiente =
          resultado.tipo === "indeterminate" || resultado.tipo === "partial";
        this.operacionContratoPendienteMid = pendiente
          ? siguientePaso === 2 ? "datos-basicos" : "cuenta-bancaria"
          : undefined;
        this.conservarRespuestaPendienteReconciliacionMid(resultado);
        this.envioIndeterminado = pendiente;
        this.estadoMensaje = resultado.mensaje;
        this.estadoDetalle = resultado.detalle;
        if (pendiente) {
          this.reconciliacionPendiente =
            this.reconciliacionContratoDisponible;
          this.estadoDetalle += this.reconciliacionContratoDisponible
            ? " Pulse Continuar para consultar el estado antes de cualquier nuevo envío."
            : " No se recibió un TerceroId consultable; no se repetirá la escritura.";
        } else {
          this.reconciliacionPendiente = false;
          this.respuestaPendienteReconciliacionMid = undefined;
          this.datosBasicosEsperadosMid = undefined;
          this.cuentaBancariaEsperadaMid = undefined;
        }
      },
    });
  }

  private refrescarProveedorPersistido(terceroId: number): void {
    this.gestionPersonasMidService
      .consultarPorTercero(terceroId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (respuesta) => {
          if (!respuesta.Success || !respuesta.Data) {
            return;
          }
          try {
            const proveedor =
              normalizarConsultaProveedorPorTerceroMid(respuesta.Data);
            const colecciones = mapearColeccionesConsultaProveedorMid(proveedor);
            this.proveedorPersistido = proveedor;
            this.contactosMid = colecciones.contactos;
            this.cuentasBancariasMid = colecciones.cuentasBancarias;
            this.documentosMid = colecciones.documentos;
            this.cuentaBancariaEditandoId =
              colecciones.cuentasBancarias.length === 1
                ? colecciones.cuentasBancarias[0]?.Id
                : this.cuentaBancariaEditandoId;
          } catch {
            // La recarga es auxiliar; no debe afectar el guardado confirmado.
          }
        },
      });
  }

  private conservarRespuestaPendienteReconciliacionMid(
    resultado: ResultadoEnvioMid,
  ): void {
    this.respuestaPendienteReconciliacionMid = resultado.respuesta;
    this.terceroMidId = resultado.terceroId ?? this.terceroMidId;
    if (resultado.proveedorId !== undefined) {
      this.proveedorMidId = resultado.proveedorId;
      this.conservarProveedorActualEnRuta(resultado.proveedorId);
    }
    if (resultado.cuentaBancariaId !== undefined) {
      this.cuentaBancariaEditandoId = resultado.cuentaBancariaId;
    }
    if (resultado.tipo === "partial") {
      this.registroParcial = true;
      this.hayCambiosPendientes = true;
    }
  }


  private reconciliarOperacionContratoMid(avanzar: boolean): void {
    const terceroId = this.terceroMidId;
    const proveedorId = this.proveedorMidId;
    const operacionPendiente = this.operacionContratoPendienteMid;
    if (
      operacionPendiente === undefined
      || (terceroId === undefined && proveedorId === undefined)
    ) {
      this.envioIndeterminado = true;
      this.estadoMensaje = "La operación sigue sin confirmación";
      this.estadoDetalle =
        "No hay identificadores suficientes para consultar el estado en los servicios disponibles. No se repetirá la escritura.";
      return;
    }

    this.guardando = true;
    this.estadoMensaje = "Verificando el estado de la operación";
    this.estadoDetalle = "Se consultará el MID antes de permitir otro envío.";
    let consultaTercero$: Observable<RespuestaMid>;
    if (terceroId !== undefined) {
      consultaTercero$ =
        this.gestionPersonasMidService.consultarPorTercero(terceroId);
    } else if (proveedorId !== undefined) {
      consultaTercero$ = this.gestionPersonasMidService
        .consultarPorProveedor(proveedorId);
    } else {
      this.guardando = false;
      this.envioIndeterminado = true;
      this.estadoMensaje = "La operación sigue sin confirmación";
      this.estadoDetalle =
        "No hay identificadores suficientes para consultar el estado. No se repetirá la escritura.";
      return;
    }

    consultaTercero$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (respuesta) => {
          try {
            if (
              !respuesta.Success
              || respuesta.Status !== "200"
              || !respuesta.Data
              || respuesta.MetaData?.Errors?.length
            ) {
              throw new Error(
                `La consulta no confirmó el estado de la operación (Status ${respuesta.Status}): ${respuesta.Message}`,
              );
            }
            const terceroIdConsultado = this.terceroMidId
              ?? respuesta.Data["TerceroId"];
            if (
              typeof terceroIdConsultado !== "number"
              || !Number.isSafeInteger(terceroIdConsultado)
              || terceroIdConsultado <= 0
            ) {
              throw new Error(
                "El MID no devolvió un TerceroId válido para el proveedor.",
              );
            }
            this.terceroMidId = terceroIdConsultado;
            if (respuesta.Data.TerceroId !== terceroIdConsultado) {
              throw new Error(
                `MID devolvió TerceroId ${String(respuesta.Data.TerceroId)}; se esperaba ${terceroIdConsultado}.`,
              );
            }
            const validacion = validarProveedorActivoCompatibleMid(
              respuesta,
              terceroIdConsultado,
              "JURIDICA",
            );
            if (!validacion.valido) {
              throw new Error(validacion.detalle);
            }
            if (
              this.proveedorMidId !== undefined
              && validacion.proveedorId !== this.proveedorMidId
            ) {
              throw new Error(
                `La consulta devolvió ProveedorId ${validacion.proveedorId}, no ${this.proveedorMidId}.`,
              );
            }

            const proveedorPersistido =
              normalizarConsultaProveedorPorTerceroMid(respuesta.Data);
            const colecciones = mapearColeccionesConsultaProveedorMid(
              proveedorPersistido,
            );
            if (operacionPendiente === "datos-basicos") {
              if (this.datosBasicosEsperadosMid === undefined) {
                throw new Error(
                  "No se conservó el payload de datos básicos que quedó sin confirmar.",
                );
              }
              const formularioPersistido =
                mapearConsultaPersonaJuridicaMid(
                  proveedorPersistido,
                  this.catalogosCaracterizacionJuridica(),
                );
              const payloadPersistido = this.esEdicionProveedor
                ? mapearActualizacionDatosBasicosJuridicaMid(
                  formularioPersistido,
                  proveedorPersistido,
                )
                : mapearDatosBasicosJuridicaMid(formularioPersistido);
              if (
                JSON.stringify(payloadPersistido)
                !== JSON.stringify(this.datosBasicosEsperadosMid)
              ) {
                throw new Error(
                  "La consulta no confirma los mismos datos básicos que se enviaron.",
                );
              }
            } else {
              const esperado = this.cuentaBancariaEsperadaMid;
              if (!esperado || !Array.isArray(respuesta.Data["CuentaBancaria"])) {
                throw new Error(
                  "La consulta no devolvió una lista completa de cuentas bancarias.",
                );
              }
              if (esperado.TerceroId !== terceroIdConsultado) {
                throw new Error(
                  "El payload bancario pendiente no corresponde al TerceroId consultado.",
                );
              }
              if (
                esperado.ContactoPago !== undefined
                || esperado.TipoConformacionCuenta !== undefined
              ) {
                throw new Error(
                  "La consulta disponible no permite confirmar ContactoPago o TipoConformacionCuenta.",
                );
              }
              const cuentaEsperada = esperado.CuentaBancaria[0];
              if (!cuentaEsperada) {
                throw new Error(
                  "No se conservó la cuenta bancaria que quedó sin confirmar.",
                );
              }
              const cuentaIdEsperada =
                cuentaEsperada.Id ?? this.cuentaBancariaEditandoId;
              const coincidencias = colecciones.cuentasBancarias.filter(
                (cuenta) =>
                  cuenta.EntidadBancariaId === cuentaEsperada.EntidadBancariaId
                  && cuenta.TipoCuentaId === cuentaEsperada.TipoCuentaId
                  && cuenta.NumeroCuenta === cuentaEsperada.NumeroCuenta
                  && (
                    cuentaEsperada.MontoCapitalAutorizado === undefined
                    || cuenta.MontoCapitalAutorizado
                      === cuentaEsperada.MontoCapitalAutorizado
                  )
                  && (
                    cuentaIdEsperada === undefined
                    || cuenta.Id === cuentaIdEsperada
                  ),
              );
              if (
                coincidencias.length !== 1
                || coincidencias[0].Id === undefined
              ) {
                throw new Error(
                  "La consulta no confirma una única cuenta con los datos enviados; no se repetirá el registro.",
                );
              }
              this.cuentaBancariaEditandoId = coincidencias[0].Id;
              this.cuentaBancariaRegistrada = true;
            }

            this.proveedorPersistido = this.proveedorPersistido
              ? combinarProveedorMidMaterializado(
                this.proveedorPersistido,
                proveedorPersistido,
              )
              : proveedorPersistido;
            this.proveedorMidId = validacion.proveedorId;
            this.conservarProveedorActualEnRuta(validacion.proveedorId);
            this.contactosMid = colecciones.contactos;
            this.cuentasBancariasMid = colecciones.cuentasBancarias;
            this.documentosMid = colecciones.documentos;
            if (!this.esEdicionProveedor) {
              this.esEdicionProveedor = true;
              this.formulario.get("nit")?.disable({ emitEvent: false });
              this.formulario.get("nitConfirmacion")?.disable({ emitEvent: false });
            }
            this.operacionContratoPendienteMid = undefined;
            this.reconciliacionPendiente = false;
            this.respuestaPendienteReconciliacionMid = undefined;
            this.datosBasicosEsperadosMid = undefined;
            this.cuentaBancariaEsperadaMid = undefined;
            this.envioIndeterminado = false;
            this.hayCambiosPendientes = false;
            this.guardando = false;
            this.estadoMensaje = "Operación confirmada por el MID";
            this.estadoDetalle =
              "La consulta confirma los datos enviados; no se repitió la escritura.";
            if (avanzar) {
              this.pasoActual =
                operacionPendiente === "datos-basicos" ? 2 : 3;
              this.cdr.detectChanges();
            }
          } catch (error) {
            this.guardando = false;
            this.envioIndeterminado = true;
            this.reconciliacionPendiente = true;
            this.estadoMensaje = "La operación sigue sin confirmación";
            this.estadoDetalle = [
              error instanceof Error
                ? error.message
                : "No se pudo validar la respuesta de consulta.",
              "No se repetirá la escritura mientras el MID no permita confirmar su resultado.",
            ].join(" ");
          }
        },
        error: (error: unknown) => {
          const resultado = resumirErrorMid(error, "consulta");
          this.guardando = false;
          this.envioIndeterminado = true;
          this.reconciliacionPendiente = true;
          this.estadoMensaje = "La operación sigue sin confirmación";
          this.estadoDetalle = `${resultado.detalle} No se repetirá la escritura.`;
        },
      });
  }

  private reconciliarProveedor(
    id: number,
    avanzar: boolean,
    omisiones: string[],
  ): void {
    const terceroId = this.terceroMidId;
    if (terceroId === undefined) {
      this.guardando = false;
      this.reconciliacionPendiente = true;
      this.estadoMensaje = "No se puede reconciliar sin un TerceroId resuelto";
      this.estadoDetalle = "No se consultó nuevamente el proveedor en el MID.";
      return;
    }
    this.guardando = true;
    this.estadoMensaje = "Reconciliando con el MID";
    this.estadoDetalle = `Consultando el TerceroId ${terceroId} antes de continuar.`;
    this.gestionPersonasMidService
      .consultarPorTercero(terceroId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (respuesta) => {
          const resultado = resumirRespuestaMid(
            respuesta,
            [],
            "consulta",
          );
          if (
            !respuesta.Success
            || !respuesta.Data
          ) {
            this.guardando = false;
            this.reconciliacionPendiente = true;
            this.estadoMensaje = resultado.mensaje;
            this.estadoDetalle = resultado.detalle;
            return;
          }
          if (respuesta.Data.TerceroId !== terceroId) {
            this.guardando = false;
            this.reconciliacionPendiente = true;
            this.estadoMensaje = "ProveedorId y TerceroId no coinciden";
            this.estadoDetalle =
              `MID devolvió TerceroId ${String(respuesta.Data.TerceroId)}; se esperaba ${terceroId}.`;
            return;
          }

          try {
            const proveedorActivo = validarProveedorActivoCompatibleMid(
              respuesta,
              terceroId,
              "JURIDICA",
            );
            if (
              !proveedorActivo.valido
              || proveedorActivo.proveedorId !== id
            ) {
              this.guardando = false;
              this.reconciliacionPendiente = true;
              this.estadoMensaje = "No se pudo confirmar el proveedor activo";
              this.estadoDetalle = proveedorActivo.valido
                ? `La consulta por TerceroId ${terceroId} devolvió ProveedorId ${proveedorActivo.proveedorId}, no ${id}.`
                : proveedorActivo.detalle;
              return;
            }
            const proveedorPersistido =
              normalizarConsultaProveedorPorTerceroMid(respuesta.Data);
            const colecciones = mapearColeccionesConsultaProveedorMid(
              proveedorPersistido,
            );
            this.proveedorPersistido = this.proveedorPersistido
              ? combinarProveedorMidMaterializado(
                this.proveedorPersistido,
                proveedorPersistido,
              )
              : proveedorPersistido;
            this.contactosMid = colecciones.contactos;
            this.cuentasBancariasMid = colecciones.cuentasBancarias;
            this.cuentaBancariaEditandoId =
              colecciones.cuentasBancarias.length === 1
                ? colecciones.cuentasBancarias[0]?.Id
                : undefined;
            this.documentosMid = colecciones.documentos;
            this.aplicarConsultaPersonaJuridica(proveedorPersistido);
          } catch (error) {
            this.guardando = false;
            this.reconciliacionPendiente = true;
            this.estadoMensaje = "No se pudo reconstruir el proveedor";
            this.estadoDetalle =
              error instanceof Error ? error.message : "Error no identificado.";
            return;
          }

          this.guardando = false;
          this.envioIndeterminado = false;
          this.reconciliacionPendiente = false;
          this.hayCambiosPendientes = this.registroParcial
            || resultado.tipo === "partial";
          this.registroParcial = this.registroParcial
            || resultado.tipo === "partial";
          if (omisiones.length > 0 || this.registroParcial) {
            this.estadoMensaje = "Guardado parcial confirmado por el MID";
            this.estadoDetalle = [
              `Id del proveedor: ${id}.`,
              ...omisiones,
              resultado.tipo === "partial" ? resultado.detalle : "",
            ].filter(Boolean).join(" ");
          } else {
            this.estadoMensaje = "Guardado confirmado por el MID";
            this.estadoDetalle = `Id del proveedor: ${id}.`;
          }

          if (avanzar) {
            this.pasoActual++;
            this.cdr.detectChanges();
          } else if (!this.hayCambiosPendientes) {
            void this.persistirDocumentosYContinuar(resultado);
          }
        },
        error: (error: unknown) => {
          const resultado = resumirErrorMid(error, "consulta");
          this.guardando = false;
          this.reconciliacionPendiente = true;
          this.estadoMensaje = "Reconciliación pendiente";
          this.estadoDetalle = resultado.detalle;
        },
      });
  }

  /** Abre la constancia con datos de ejemplo, sin enviar nada al MID. */
  verConstanciaEjemplo(): void {
    const resumen = this.crearResumenEjemplo();
    this.esConstanciaEjemplo = true;
    this.resumenRadicacion = resumen;
    this.registroCompletado = true;

    void this.calcularHashRadicacion(resumen).then((hash) => {
      if (this.resumenRadicacion === resumen) {
        this.resumenRadicacion = { ...resumen, hash };
      }
    });
  }

  /** Vuelve al formulario solo si la constancia abierta es la de ejemplo. */
  volverDesdeConstancia(): void {
    if (!this.esConstanciaEjemplo) {
      this.regresarARegistroInicial();
      return;
    }
    this.esConstanciaEjemplo = false;
    this.registroCompletado = false;
    this.resumenRadicacion = null;
  }

  /** Sustituye el formulario por la constancia cuando el MID confirma. */
  private prepararConstancia(resultado: ResultadoEnvioMid): void {
    const resumen = this.construirResumenRadicacion(resultado);
    this.esConstanciaEjemplo = false;
    this.resumenRadicacion = resumen;
    this.registroCompletado = true;
    /*
     * La constancia sustituye al formulario desde una continuación async
     * (después de persistir documentos). Forzamos la detección para que el
     * usuario vea el radicado sin tener que interactuar con la página.
     */
    this.cdr.detectChanges();

    void this.calcularHashRadicacion(resumen).then((hash) => {
      if (this.resumenRadicacion === resumen) {
        this.resumenRadicacion = { ...resumen, hash };
        this.cdr.detectChanges();
      }
    });
  }

  private construirResumenRadicacion(
    resultado: ResultadoEnvioMid,
  ): ResumenRadicacionProveedor {
    const valores = this.formulario.getRawValue() as Record<string, unknown>;
    const nit = String(valores["nit"] ?? "").trim();
    const dv = String(valores["digitoVerificacion"] ?? "").trim();
    const numeroDocumento = dv ? `${nit}-${dv}` : nit;

    const representante = [
      valores["primerNombre"],
      valores["segundoNombre"],
      valores["primerApellido"],
      valores["segundoApellido"],
    ]
      .map((parte) => String(parte ?? "").trim())
      .filter(Boolean)
      .join(" ");

    const tipoDocumentoRepresentante = this.nombreTipoDocumentoRepresentante(
      valores["tipoDocumentoRepresentante"],
    );
    const numeroDocumentoRepresentante = String(
      valores["documentoRepresentante"] ?? "",
    ).trim();
    const documentoRepresentante = [
      tipoDocumentoRepresentante,
      numeroDocumentoRepresentante,
    ]
      .filter(Boolean)
      .join(" ");

    const idsCiiu = Array.isArray(valores["actividadesCiiu"])
      ? (valores["actividadesCiiu"] as unknown[])
      : [];
    const principalId = valores["actividadCiiuPrincipalId"];
    const seleccionadas = idsCiiu
      .map((id) =>
        this.catalogoCiiu.find(
          (opcion) => String(opcion.id) === String(id),
        ),
      )
      .filter((opcion): opcion is OpcionCatalogo => opcion !== undefined);
    const principal =
      seleccionadas.find(
        (opcion) => String(opcion.id) === String(principalId),
      ) ?? seleccionadas[0];
    const secundarias = seleccionadas
      .filter((opcion) => opcion.id !== principal?.id)
      .map((opcion) => this.etiquetaCiiu(opcion));

    const idRadicado = resultado.terceroId ?? resultado.proveedorId;

    return {
      nombreCompleto:
        String(valores["razonSocial"] ?? "").trim()
        || "Sin razón social registrada",
      tipoDocumento: "",
      numeroDocumento: numeroDocumento || "No registrado",
      ciudadExpedicion: this.nombreCiudadDomicilio(),
      tipoSolicitante: "Persona Jurídica - Proveedor",
      representanteLegal: representante || undefined,
      documentoRepresentante: documentoRepresentante || undefined,
      ciiuPrincipal: principal
        ? this.etiquetaCiiu(principal)
        : "No registrada",
      ciiuSecundarias: secundarias,
      correoPersonal: String(
        valores["correoNotificaciones"] ?? "",
      ).trim(),
      correoTesoreria: String(valores["correoPagos"] ?? "").trim(),
      radicado:
        idRadicado !== undefined
          ? `RUPBP-${idRadicado}`
          : "RUPBP-PENDIENTE",
      fechaRadicacion: new Date(),
      hash: null,
      proveedorId: resultado.proveedorId,
      parcial: resultado.tipo === "partial",
      observaciones:
        resultado.tipo === "partial" ? resultado.detalle : undefined,
    };
  }

  private crearResumenEjemplo(): ResumenRadicacionProveedor {
    return {
      nombreCompleto: "Soluciones Tecnológicas e Integraciones S.A.S.",
      tipoDocumento: "",
      numeroDocumento: "900.845.120-3",
      ciudadExpedicion: "Bogotá D.C.",
      tipoSolicitante: "Persona Jurídica - Proveedor",
      representanteLegal: "Carlos Eduardo Rodríguez Patiño",
      documentoRepresentante: "C.C. 80.234.567",
      ciiuPrincipal: "CIIU 6201 - Desarrollo de sistemas informáticos",
      ciiuSecundarias: [
        "CIIU 6202 - Consultoría informática y gestión de instalaciones informáticas",
        "CIIU 6209 - Otras actividades de tecnologías de información y servicios de computación",
      ],
      correoPersonal: "notificaciones@integratech.com.co",
      correoTesoreria: "pagos@integratech.com.co",
      radicado: "RUPBP-74526255769",
      fechaRadicacion: new Date(),
      hash: null,
      proveedorId: 74526255769,
      parcial: false,
    };
  }

  private nombreCiudadDomicilio(): string {
    const idCiudad = this.formulario.get("ciudad")?.value;
    const ciudad = this.ciudadesDomicilio.find(
      (opcion) => String(opcion.id) === String(idCiudad),
    );
    if (ciudad) {
      return ciudad.nombre;
    }
    const idDepartamento = this.formulario.get("departamento")?.value;
    return (
      this.departamentos.find(
        (opcion) => String(opcion.id) === String(idDepartamento),
      )?.nombre ?? ""
    );
  }

  private nombreTipoDocumentoRepresentante(valor: unknown): string {
    const opcion = this.catalogos?.tipoDocumento.find(
      tipoDocumento => tipoDocumento.id === Number(valor),
    );
    switch (opcion?.codigo?.toUpperCase()) {
      case "CC":
        return "C.C.";
      case "CE":
        return "C.E.";
      case "PAS":
        return "Pasaporte";
      default:
        return opcion?.nombre ?? "";
    }
  }

  private etiquetaCiiu(opcion: OpcionCatalogo): string {
    const nombre =
      opcion.nombre?.trim()
      || opcion.descripcion?.trim()
      || "Actividad económica";
    return `CIIU ${opcion.codigo ?? opcion.id} - ${nombre}`;
  }

  /**
   * Hash de referencia local. No sustituye la firma ni el radicado del MID:
   * sirve para que la constancia tenga una huella verificable del envío.
   */
  private async calcularHashRadicacion(
    resumen: ResumenRadicacionProveedor,
  ): Promise<string | null> {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      return null;
    }
    try {
      const texto = [
        resumen.radicado,
        resumen.proveedorId ?? "",
        resumen.fechaRadicacion.toISOString(),
      ].join("|");
      const digest = await subtle.digest(
        "SHA-256",
        new TextEncoder().encode(texto),
      );
      return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      return null;
    }
  }

  /** NIT usado como clave del registro documental. */
  get referenciaDocumentos(): string {
    return String(this.formulario.get("nit")?.value ?? "").trim();
  }

  private configurarDocumentos(): void {
    const cambio = this.documentosRegistroService.configurar({
      claveRegistro: `P_JURIDICA:${this.referenciaDocumentos}`,
      tipoRegistro: "P_JURIDICA",
      proveedorId: this.proveedorMidId,
      tipoDocumentoIdentificacion: "NIT",
      numeroDocumentoIdentificacion: this.referenciaDocumentos,
    });

    if (cambio) {
      ["rutArchivo", "rupArchivo"].forEach((control) => {
        this.formulario.get(control)?.setValue(null, { emitEvent: false });
        this.formulario.get(control)?.markAsUntouched();
      });
    }

    void this.cargarDocumentosExistentes();
  }

  private async cargarDocumentosExistentes(): Promise<void> {
    if (this.proveedorMidId === undefined) {
      return;
    }

    await this.documentosRegistroService.cargarExistentes(this.proveedorMidId);

    const error = this.documentosRegistroService.errorCargaExistentes();
    if (error) {
      this.alertService.showAlert("Documentos existentes", error);
    }

    if (this.documentosRegistroService.documento("rupArchivo")) {
      this.formulario.get("tieneRup")?.setValue(true, { emitEvent: false });
    }

    this.aplicarDocumentosExistentes();
    this.formulario.get("rupArchivo")?.updateValueAndValidity({
      emitEvent: false,
    });
  }

  private aplicarDocumentosExistentes(): void {
    for (const control of ["rutArchivo", "rupArchivo"]) {
      const documento = this.documentosRegistroService.documento(control);
      const campo = this.formulario.get(control);
      if (!documento || !campo || campo.value instanceof File) {
        continue;
      }

      campo.setValue(documento.nombre as unknown as File, {
        emitEvent: false,
      });
      campo.markAsUntouched();
      campo.updateValueAndValidity({ emitEvent: false });
    }
  }

  private async persistirDocumentosYContinuar(
    resultado: ResultadoEnvioMid,
  ): Promise<void> {
    this.guardando = true;
    try {
      const persistencia = await this.documentosRegistroService.persistir(
        resultado.proveedorId ?? this.proveedorMidId,
      );

      if (persistencia.errores.length > 0) {
        this.alertService.showAlert(
          "Registro completado con documentos pendientes",
          `No se pudieron asociar ${persistencia.errores.length} documento(s): ${persistencia.errores.join(" ")}`,
        );
      }
    } catch (error) {
      console.error("No se pudieron persistir los documentos:", error);
      this.alertService.showAlert(
        "Documentos pendientes",
        "El proveedor se registró, pero no se pudieron asociar los documentos al gestor documental.",
      );
    } finally {
      this.guardando = false;
    }

    this.prepararConstancia(resultado);
  }

  continuar(): void {
    if (this.guardando) {
      return;
    }
    if (this.operacionContratoPendienteMid) {
      this.reconciliarOperacionContratoMid(true);
      return;
    }
    if (this.envioIndeterminado) {
      return;
    }
    if (
      this.pasoActual === 3
      && this.documentosRegistroService.estaCargandoExistentes()
    ) {
      this.estadoMensaje = "Cargando documentos";
      this.estadoDetalle = "Espera a que se recuperen los documentos del proveedor.";
      return;
    }
    if (this.documentosRegistroService.hayPendientes()) {
      const conError = this.documentosRegistroService.documentosConError();
      this.estadoMensaje = "Hay documentos pendientes";
      this.estadoDetalle = conError.length
        ? "Reintenta o quita los documentos con error antes de continuar."
        : "Espera a que terminen las cargas de documentos antes de continuar.";
      return;
    }

    if (!this.validarFormulario()) {
      this.estadoMensaje = "Revise los campos obligatorios del paso";
      this.estadoDetalle = "No se envió información al MID porque el paso no es válido.";
      return;
    }

    if (this.pasoActual === 2) {
      this.configurarDocumentos();
    }

    this.guardarPasoActual(true);
  }

  regresar(): void {
    if (!this.guardando && !this.envioIndeterminado && this.pasoActual > 1) {
      this.pasoActual--;
    }
  }

  irAlPaso(paso: number): void {
    if (this.guardando || paso < 1 || paso > this.pasos.length) {
      return;
    }
    if (paso < this.pasoActual) {
      this.pasoActual = paso;
      if (paso === 3) {
        this.configurarDocumentos();
      }
      return;
    }

    if (paso > this.pasoActual) {
      this.continuar();
    }
  }

  private validarFormulario(): boolean {
    const nombresControles = camposPorPaso[this.pasoActual] ?? [];
    const camposConError = nombresControles
      .filter(controlName => this.formulario.get(controlName)?.invalid
        || (controlName === 'ciudad' && !this.ciudadValida()));
    const erroresCoincidencia = [
      ["nitNoCoincide", "el NIT y su confirmación"],
      ["cuentaNoCoincide", "el número de cuenta y su confirmación"],
      ["correoPagosNoCoincide", "el correo de pagos y su confirmación"],
      ["correoNotificacionesNoCoincide", "el correo de notificaciones y su confirmación"],
    ]
      .filter(([clave]) => this.formulario.hasError(clave))
      .map(([, etiqueta]) => etiqueta);

    if (camposConError.length === 0 && erroresCoincidencia.length === 0) {
      return true;
    }

    camposConError.forEach(controlName => this.formulario.get(controlName)?.markAsTouched());
    const detalle = [
      camposConError.length
        ? `Campos con error: ${camposConError.join(", ")}.`
        : "",
      erroresCoincidencia.length
        ? `Confirmaciones que no coinciden: ${erroresCoincidencia.join(", ")}.`
        : "",
    ].filter(Boolean).join(" ");
    this.estadoMensaje = "Revise los campos obligatorios del paso";
    this.estadoDetalle = `No se envió información al MID porque el paso no es válido. ${detalle}`;
    return false;
  }

  formulario: FormGroup = new FormGroup({
    nit: new FormControl('', [
      Validators.required,
      Validators.maxLength(50),
      Validators.pattern(NIT),
    ]),
    digitoVerificacion: new FormControl('', [Validators.required, Validators.pattern(DIGITO_VERIFICACION)]),
    nitConfirmacion: new FormControl('', [
      Validators.required,
      Validators.maxLength(50),
      Validators.pattern(NIT),
    ]),
    procedencia: new FormControl<number | null>(null, Validators.required),
    paisOrigen: new FormControl<number | null>(null, Validators.required),
    departamentoOrigen: new FormControl<number | null>(null),
    ciudadOrigen: new FormControl<number | null>(null),
    codigoPostal: new FormControl('', [
      Validators.maxLength(16),
      Validators.pattern(/^[^\u0000-\u001F\u007F-\u009F]*$/),
    ]),
    paisDomicilio: new FormControl<number | null>(null, Validators.required),
    tipoConformacionLegal: new FormControl<number | null>(null, Validators.required),
    razonSocial: new FormControl('', [
      validarTextoRequerido,
      validarLongitudRecortada(255),
      Validators.pattern(RAZON_SOCIAL_SIN_CONTROLES),
    ]),
    tipoDocumentoRepresentante: new FormControl<number | null>(null, Validators.required),
    documentoRepresentante: new FormControl('', [Validators.required, Validators.pattern(SOLO_DIGITOS)]),
    cargoRepresentante: new FormControl<number | null>(null, Validators.required),
    primerApellido: new FormControl('', Validators.required),
    segundoApellido: new FormControl(''),
    primerNombre: new FormControl('', Validators.required),
    segundoNombre: new FormControl(''),
    regimenContributivo: new FormControl<number | null>(null, Validators.required),
    sujetoRetencion: new FormControl<boolean | null>(null, Validators.required),
    agenteRetenedor: new FormControl<boolean | null>(null, Validators.required),
    responsableIca: new FormControl<boolean | null>(null, Validators.required),
    responsableIva: new FormControl<boolean | null>(null, Validators.required),
    clasificacionPyme: new FormControl<boolean | null>(null, Validators.required),
    registroMercantilActivo: new FormControl<boolean | null>(null, Validators.required),
    exclusividadImportacion: new FormControl<boolean | null>(null, Validators.required),
    calidadGranContribuyente: new FormControl<string | null>(null, Validators.required),
    departamento: new FormControl<number | null>(null, Validators.required),
    ciudad: new FormControl<number | null>({ value: null, disabled: true }, Validators.required),
    tipoVia: new FormControl<number | null>(null, Validators.required),
    detalleVia: new FormControl('', Validators.required),
    numeroCruce: new FormControl('', Validators.required),
    placaPuerta: new FormControl('', Validators.required),
    interiorTipo: new FormControl<number | null>(null),
    detalleInterior: new FormControl(''),
    direccionExterior: new FormControl(''),
    correoNotificaciones: new FormControl('', [Validators.required, Validators.pattern(CORREO)]),
    correoNotificacionesConfirmacion: new FormControl('', [Validators.required, Validators.pattern(CORREO)]),
    extension: new FormControl('', Validators.pattern(SOLO_DIGITOS)),
    telefonoAlterno: new FormControl('', [Validators.required, Validators.pattern(TELEFONO)]),
    sitioWeb: new FormControl('', Validators.pattern(URL_HTTP)),
    contactoComercial: new FormControl(''),
    telefonoAsesor: new FormControl('', Validators.pattern(TELEFONO)),
    banco: new FormControl<number | null>(null, Validators.required),
    tipoCuenta: new FormControl<number | null>(null, Validators.required),
    numeroCuenta: new FormControl('', [
      validarTextoRequerido,
      validarLongitudRecortada(50),
      Validators.pattern(CUENTA_BANCARIA),
    ]),
    numeroCuentaConfirmacion: new FormControl('', [
      validarTextoRequerido,
      validarLongitudRecortada(50),
      Validators.pattern(CUENTA_BANCARIA),
    ]),
    tipoConformacion: new FormControl<number | null>(null),
    capitalAutorizado: new FormControl('', validarMontoCapitalAutorizado),
    correoPagos: new FormControl('', [
      Validators.maxLength(100),
      validarCorreoOpcional,
    ]),
    correoPagosConfirmacion: new FormControl('', [
      Validators.maxLength(100),
      validarCorreoOpcional,
    ]),
    rutArchivo: new FormControl<File | null>(null, Validators.required),
    tieneRup: new FormControl<boolean>(false),
    rupArchivo: new FormControl<File | null>(null, requiereArchivoRup),
    actividadesCiiu: new FormControl<number[]>([], Validators.minLength(1)),
    actividadCiiuPrincipalId: new FormControl<number | null>(null, Validators.required),
    descripcionServicios: new FormControl('', validarTextoEnriquecido(2000)),
    aceptaTratamiento: new FormControl(false, Validators.requiredTrue),
  }, {
    validators: [
      validarCoincidencia("nit", "nitConfirmacion", "nitNoCoincide"),
      validarCoincidencia(
        "numeroCuenta",
        "numeroCuentaConfirmacion",
        "cuentaNoCoincide",
      ),
      validarCoincidencia(
        "correoPagos",
        "correoPagosConfirmacion",
        "correoPagosNoCoincide",
        true,
      ),
      validarCoincidencia(
        "correoNotificaciones",
        "correoNotificacionesConfirmacion",
        "correoNotificacionesNoCoincide",
      ),
    ],
  });

}