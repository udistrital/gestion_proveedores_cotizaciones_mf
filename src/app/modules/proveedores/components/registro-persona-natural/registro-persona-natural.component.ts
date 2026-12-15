import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  inject,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  AbstractControl,
  FormBuilder,
  FormControl,
  FormGroup,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from "@angular/forms";
import { ActivatedRoute, Router } from "@angular/router";
import {
  asapScheduler,
  firstValueFrom,
  from,
  Observable,
  of,
  Subject,
} from "rxjs";
import {
  catchError,
  observeOn,
  switchMap,
  tap,
  timeout,
} from "rxjs/operators";
import {
  CatalogosPersonaNaturalPaso1,
  CatalogosPersonaNaturalPaso2,
  OpcionNatural,
  RegistroPersonaNaturalCatalogosService,
} from "./registro-persona-natural-catalogos.service";
import {
  combinarProveedorMidMaterializado,
  mapearColeccionesConsultaProveedorMid,
  mapearConsultaPersonaNaturalMid,
  normalizarConsultaProveedorPorTerceroMid,
  validarProveedorActivoCompatibleMid,
} from "../../services/gestion-personas-mid.mapper";
import {
  esCorreoContactoPagoValido,
  mapearActualizacionDatosBasicosNaturalMid,
  mapearCuentaBancariaNaturalMid,
  mapearDatosBasicosNaturalMid,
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
import { textoPlanoDesdeHtml } from "src/app/shared/utils/texto-plano";
import { AlertService } from "src/app/shared/services/alert.service";
import { DocumentosRegistroService } from "../../services/documentos-registro.service";
import { ResumenRadicacionProveedor } from "./registro-persona-natural-exito/registro-persona-natural-exito.model";
import { CIIU_PERSONA_NATURAL } from "./registro-persona-natural-paso-4/ciiu-persona-natural";
import {
  CatalogosCaracterizacionNatural,
  mapearCaracterizacionNaturalMid,
} from "../../services/gestion-personas-caracterizacion.mapper";
import { UserService } from "src/app/core/services/user.service";
import { environment } from "src/environments/environment";

export interface EstadoCatalogoNatural {
  cargando: boolean;
  error: string | null;
}

export interface EstadoListaNatural extends EstadoCatalogoNatural {
  opciones: OpcionNatural[];
}

export type ClaveGeografiaNatural =
  | "departamentosExpedicion"
  | "ciudadesExpedicion"
  | "departamentosResidencia"
  | "ciudadesResidencia";

interface EnlaceGeografia {
  clave: ClaveGeografiaNatural;
  tipo: "D" | "C";
  entrada: Subject<{ id: unknown; limpiar: boolean }>;
  ultimoPadre: unknown;
  controlHijo: string | null;
}

const CUENTA_BANCARIA_NATURAL =
  /^[^,:\u0000-\u001F\u007F-\u009F]*$/;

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
    : { email: true };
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

function validarFechaNoFutura(
  control: AbstractControl,
): ValidationErrors | null {
  const valor = control.value;
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return null;
  }
  const fecha = new Date(`${valor}T00:00:00Z`);
  if (
    Number.isNaN(fecha.getTime())
    || fecha.toISOString().slice(0, 10) !== valor
  ) {
    return null;
  }
  const ahora = new Date();
  const hoy = [
    ahora.getFullYear(),
    String(ahora.getMonth() + 1).padStart(2, "0"),
    String(ahora.getDate()).padStart(2, "0"),
  ].join("-");
  return valor > hoy ? { fechaFutura: true } : null;
}

function validarNumeroDocumentoNatural(
  control: AbstractControl,
): ValidationErrors | null {
  const valor = typeof control.value === "string"
    ? control.value.trim()
    : "";
  if (!valor) {
    return { required: true };
  }
  if (valor.length > 50) {
    return {
      maxlength: { requiredLength: 50, actualLength: valor.length },
    };
  }
  return /[\s,:\u0000-\u001F\u007F-\u009F]/.test(valor)
    ? { pattern: true }
    : null;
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

function validarInteresAfc(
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
  const interes = typeof valor === "number"
    ? valor
    : typeof valor === "string"
      ? Number(valor)
      : Number.NaN;
  return Number.isFinite(interes) && interes >= 0 && interes <= 1
    ? null
    : { interesAfc: true };
}

@Component({
  selector: "app-registro-persona-natural",
  templateUrl: "./registro-persona-natural.component.html",
  styleUrls: ["./registro-persona-natural.component.scss"],
  standalone: false,
  providers: [DocumentosRegistroService],
})
export class RegistroPersonaNaturalComponent implements OnInit {
  private static readonly TELEFONO =
    /^\+?\d[\d\s().-]*(?:Ext\.\s*\d+)?$/;

  /**
   * Máximo de caracteres visibles de un texto enriquecido.
   *
   * El editor guarda HTML; contar el marcado haría que el límite se agotara
   * antes de tiempo. La validación usa el texto plano del editor.
   */
  private static maxTextoEnriquecido(maximo: number): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const texto = textoPlanoDesdeHtml(String(control.value ?? ""));
      return texto.length > maximo
        ? {
            maxlength: {
              requiredLength: maximo,
              actualLength: texto.length,
            },
          }
        : null;
    };
  }

  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  private readonly catalogosService = inject(RegistroPersonaNaturalCatalogosService);
  private readonly gestionPersonasMidService = inject(GestionPersonasMidService);
  private readonly userService = inject(UserService);

  catalogosPaso1: CatalogosPersonaNaturalPaso1 | null = null;
  estadoPaso1: EstadoCatalogoNatural = { cargando: false, error: null };
  catalogosPaso2: CatalogosPersonaNaturalPaso2 | null = null;
  estadoPaso2: EstadoCatalogoNatural = { cargando: false, error: null };

  /** Catálogo CIIU que alimenta el paso 4 y la constancia. */
  catalogoCiiu: OpcionNatural[] = [];
  estadoCiiu: EstadoCatalogoNatural = { cargando: false, error: null };

  readonly geografia: Record<ClaveGeografiaNatural, EstadoListaNatural> = {
    departamentosExpedicion: { opciones: [], cargando: false, error: null },
    ciudadesExpedicion: { opciones: [], cargando: false, error: null },
    departamentosResidencia: { opciones: [], cargando: false, error: null },
    ciudadesResidencia: { opciones: [], cargando: false, error: null },
  };

  private readonly enlaces: Record<ClaveGeografiaNatural, EnlaceGeografia> = {
    departamentosExpedicion: this.crearEnlace("departamentosExpedicion", "D", "identificacion.departamentoExpedicion"),
    ciudadesExpedicion: this.crearEnlace("ciudadesExpedicion", "C", "identificacion.ciudadExpedicion"),
    departamentosResidencia: this.crearEnlace("departamentosResidencia", "D", "residencia.departamentoResidencia"),
    ciudadesResidencia: this.crearEnlace("ciudadesResidencia", "C", "residencia.ciudadMunicipioResidencia"),
  };
  private ciudadExpedicionPendiente?: number;
  private solicitudGeografiaExpedicion = 0;
  private ubicacionesPaso1Error = false;
  private errorPrecargaCiudadExpedicion?: string;

  currentStep = 1;
  readonly totalSteps = 4;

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

  /** true cuando el MID confirmó el registro y debe mostrarse la constancia. */
  registroCompletado = false;
  /** Datos de la constancia; null mientras no se haya radicado. */
  resumenRadicacion: ResumenRadicacionProveedor | null = null;

  /**
   * TEMPORAL: identifica la constancia abierta con datos de ejemplo desde el
   * paso 4. Permite volver al formulario sin navegar fuera del registro.
   */
  esConstanciaEjemplo = false;

  readonly pasosStepper: Array<{
    numero: number;
    nombre: string;
    subtitulo?: string;
  }> = [
    {
      numero: 1,
      nombre: "Identificación y Caracterización",
    },
    {
      numero: 2,
      nombre: "Afiliaciones y Finanzas",
    },
    {
      numero: 3,
      nombre: "Documentos y RUT",
    },
    {
      numero: 4,
      nombre: "Actividad y Declaración",
    },
  ];

  /** El paso 4 se muestra activo, con el sello de verificación y "Éxito". */
  readonly pasosStepperExito = this.pasosStepper.map((paso) =>
    paso.numero === this.totalSteps
      ? { ...paso, icono: "verified", subtitulo: "Éxito" }
      : paso,
  );

  personaNaturalForm: FormGroup;

  // =========================================================
  // PASO 1
  // =========================================================

  get identificacionForm(): FormGroup {
    return this.personaNaturalForm.get("identificacion") as FormGroup;
  }

  get caracterizacionForm(): FormGroup {
    return this.personaNaturalForm.get("caracterizacion") as FormGroup;
  }

  get experienciaForm(): FormGroup {
    return this.personaNaturalForm.get("experiencia") as FormGroup;
  }

  get tributarioForm(): FormGroup {
    return this.personaNaturalForm.get("tributario") as FormGroup;
  }

  get residenciaForm(): FormGroup {
    return this.personaNaturalForm.get("residencia") as FormGroup;
  }

  get contactoForm(): FormGroup {
    return this.personaNaturalForm.get("contacto") as FormGroup;
  }

  /** Respuesta del paso 1 sobre declaración de renta (fuente única). */
  get declaranteRenta(): boolean | null {
    return this.tributarioForm.get("declaranteRenta")?.value ?? null;
  }

  // =========================================================
  // PASO 2
  // =========================================================

  get afiliacionesFinanzasForm(): FormGroup {
    return this.personaNaturalForm.get("afiliacionesFinanzas") as FormGroup;
  }

  // =========================================================
  // PASO 3
  // =========================================================

  get documentosForm(): FormGroup {
    return this.personaNaturalForm.get("documentos") as FormGroup;
  }

  /** Número de identificación usado como clave del registro documental. */
  get referenciaDocumentos(): string {
    return String(
      this.personaNaturalForm.get("identificacion.numeroDocumento")?.value ?? "",
    ).trim();
  }

  get tipoDocumentoIdentificacion(): string | undefined {
    return this.codigoTipoDocumento(
      this.personaNaturalForm.get("identificacion.tipoDocumento")?.value,
    );
  }

  // =========================================================
  // PASO 4
  // =========================================================

  get actividadDeclaracionForm(): FormGroup {
    return this.personaNaturalForm.get("actividadDeclaracion") as FormGroup;
  }

  constructor(
    private readonly fb: FormBuilder,
    private readonly router: Router,
    readonly documentosRegistroService: DocumentosRegistroService,
    private readonly alertService: AlertService,
  ) {
    this.personaNaturalForm = this.fb.group({
      // =======================================================
      // PASO 1 - IDENTIFICACIÓN
      // =======================================================

      identificacion: this.fb.group(
        {
          primerApellido: ["", [validarTextoRequerido, validarLongitudRecortada(100)]],
          segundoApellido: ["", validarLongitudRecortada(100)],
          primerNombre: ["", [validarTextoRequerido, validarLongitudRecortada(100)]],
          segundoNombre: ["", validarLongitudRecortada(100)],

          tipoDocumento: ["", Validators.required],
          confirmarTipoDocumento: ["", Validators.required],

          numeroDocumento: [
            "",
            [Validators.required, validarNumeroDocumentoNatural],
          ],
          confirmarNumeroDocumento: [
            "",
            [Validators.required, validarNumeroDocumentoNatural],
          ],

          dv: ["", Validators.maxLength(1)],

          fechaExpedicion: ["", validarFechaNoFutura],
          paisExpedicion: ["", Validators.required],
          departamentoExpedicion: ["", Validators.required],
          ciudadExpedicion: [""],

          fechaNacimiento: ["", validarFechaNoFutura],
          rangoEdad: ["", Validators.required],
          genero: ["", Validators.required],
          paisNacimiento: ["", Validators.required],

          perfilRolPrincipal: ["", Validators.required],
        },
        {
          validators: [
            this.camposCoinciden(
              "tipoDocumento",
              "confirmarTipoDocumento",
            ),
            this.camposCoinciden(
              "numeroDocumento",
              "confirmarNumeroDocumento",
            ),
          ],
        },
      ),

      // =======================================================
      // PASO 1 - CARACTERIZACIÓN
      // =======================================================

      caracterizacion: this.fb.group({
        grupoEtnico: ["", Validators.required],
        seReconoceComo: [""],
        orientacionSexual: [""],

        esMigrante: this.fb.control<boolean | null>(null, Validators.required),
        victimaConflictoArmado: this.fb.control<boolean | null>(null, Validators.required),

        tieneHijos: this.fb.control<boolean | null>(null, Validators.required),
        numeroHijos: ["", [Validators.min(0), Validators.pattern(/^\d+$/)]],

        esCabezaFamilia: this.fb.control<boolean | null>(null, Validators.required),
        esPep: this.fb.control<boolean | null>(null, Validators.required),
        personasACargo: this.fb.control<boolean | null>(null, Validators.required),

        estadoCivil: ["", Validators.required],
        discapacidad: ["", Validators.required],
        esReincorporado: this.fb.control<boolean | null>(null, Validators.required),
        esPrimeraVinculacion: this.fb.control<boolean | null>(null, Validators.required),

        dependienteHijoMejorEdad: this.fb.control(false),
        dependienteHijoMenos23Estudiando: this.fb.control(false),
        dependienteHijoMas23Discapacitado: this.fb.control(false),
        dependienteConyuge: this.fb.control(false),
        dependientePadreOHermano: this.fb.control(false),
      }),

      // =======================================================
      // PASO 1 - EXPERIENCIA
      // =======================================================

      experiencia: this.fb.group({
        experienciaLaboralTotal: [
          "",
          [Validators.required, Validators.min(0)],
        ],
        experienciaProfesional: [
          "",
          [Validators.required, Validators.min(0)],
        ],
      }),

      // =======================================================
      // PASO 1 - INFORMACIÓN TRIBUTARIA
      // =======================================================

      tributario: this.fb.group({
        declaranteRenta: this.fb.control<boolean | null>(null, Validators.required),
        medicinaPrepagada: this.fb.control<boolean | null>(null, Validators.required),
        cuentaAfc: this.fb.control<boolean | null>(null, Validators.required),
        responsableIva: this.fb.control<boolean | null>(null, Validators.required),
        resideFiscalmenteColombia: this.fb.control<boolean | null>(null, Validators.required),
        aportesPensionVoluntaria: this.fb.control<boolean | null>(null, Validators.required),
        valorUvtPrepagada: ["", validarMontoCapitalAutorizado],
        interesViviendaAfc: ["", validarInteresAfc],
        valorAfc: ["", validarMontoCapitalAutorizado],
        valorPensionVoluntaria: ["", validarMontoCapitalAutorizado],
      }),

      // =======================================================
      // PASO 1 - RESIDENCIA Y DIRECCIÓN
      // =======================================================

      residencia: this.fb.group({
        paisResidencia: ["", Validators.required],
        departamentoResidencia: ["", Validators.required],
        ciudadMunicipioResidencia: ["", Validators.required],

        via: ["", Validators.required],
        detalleVia: ["", Validators.required],
        numeroCruce: ["", Validators.required],
        placaPuerta: ["", Validators.required],

        interior1: [""],
        detalleInterior: [""],

        direccionExterior: [""],
      }),

      // =======================================================
      // PASO 1 - CONTACTO
      // =======================================================

      contacto: this.fb.group(
        {
          correoElectronico: [
            "",
            [Validators.required, Validators.email],
          ],

          confirmarCorreoElectronico: [
            "",
            [Validators.required, Validators.email],
          ],

          telefonoCelular: [
            "",
            [
              Validators.required,
              Validators.pattern(
                RegistroPersonaNaturalComponent.TELEFONO,
              ),
            ],
          ],
          otroContacto: [
            "",
            [
              Validators.required,
              Validators.pattern(
                RegistroPersonaNaturalComponent.TELEFONO,
              ),
            ],
          ],

          extensionTelefonica: [""],

          sitioWebPortafolio: [
            "",
            Validators.pattern(/^https?:\/\/.+/),
          ],

          contactoEmergencia: [""],
          telefonoContactoEmergencia: [""],
        },
        {
          validators: [
            this.camposCoinciden(
              "correoElectronico",
              "confirmarCorreoElectronico",
            ),
          ],
        },
      ),

      // =======================================================
      // PASO 2 - AFILIACIONES Y FINANZAS
      // =======================================================

      afiliacionesFinanzas: this.fb.group({
        pensionadoAsignacionRetiro: this.fb.control<boolean | null>(
          null,
          Validators.required,
        ),

        eps: ["", Validators.required],
        afp: ["", Validators.required],
        ccf: [""],

        entidadBancaria: ["", Validators.required],
        tipoCuenta: ["", Validators.required],
        numeroCuentaBancaria: [
          "",
          [
            Validators.required,
            validarTextoRequerido,
            validarLongitudRecortada(50),
            Validators.pattern(CUENTA_BANCARIA_NATURAL),
          ],
        ],

        correoNotificacionesTesoreria: [
          "",
          [validarCorreoOpcional, Validators.maxLength(100)],
        ],

        autorizacionGiro: [false],

        capitalAutorizadoPatrimonio: ["", validarMontoCapitalAutorizado],
      }),

      // =======================================================
      // PASO 3 - DOCUMENTOS
      // =======================================================

      documentos: this.fb.group({
        // Declaración de Renta
        declaracionRentaArchivo: [null],

        // RUT
        rutArchivo: [null, Validators.required],
        rutNitCedula: [""],
        rutDv: ["", Validators.maxLength(1)],
        rutRazonSocialNombre: [""],
        rutResponsabilidades: [""],
        rutFechaGeneracion: [""],

        // RUP
        aplicaRup: ["no"],
        certificadoRup: [null],
      }),

      // =======================================================
      // PASO 4 - ACTIVIDAD Y DECLARACIÓN
      // =======================================================

      actividadDeclaracion: this.fb.group(
        {
          actividadesCiiu: this.fb.control<number[]>([]),
          actividadCiiuPrincipalId: this.fb.control<number | null>(null),

          portafolioCapacidadEntrega: [
            "",
            RegistroPersonaNaturalComponent.maxTextoEnriquecido(2000),
          ],

          consentimientoExpreso: [
            false,
            Validators.requiredTrue,
          ],
        },
        { validators: [this.validarCiiu.bind(this)] },
      ),
    });

    // =========================================================
    // VALIDACIÓN CONDICIONAL: NÚMERO DE HIJOS
    // =========================================================

    this.personaNaturalForm
      .get("identificacion.tipoDocumento")
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.sincronizarValidadoresDocumento();
      });

    this.personaNaturalForm
      .get("caracterizacion.tieneHijos")
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((tieneHijos) => {
        const numeroHijos = this.personaNaturalForm.get(
          "caracterizacion.numeroHijos",
        );

        if (this.esRespuestaAfirmativa(tieneHijos)) {
          numeroHijos?.setValidators([
            Validators.required,
            Validators.min(0),
            Validators.pattern(/^\d+$/),
          ]);
        } else {
          numeroHijos?.clearValidators();
          numeroHijos?.setValue("");
        }

        numeroHijos?.updateValueAndValidity();
      });

    this.personaNaturalForm
      .get("caracterizacion.personasACargo")
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((personasACargo) => {
        if (personasACargo === true) {
          return;
        }
        for (const control of [
          "dependienteHijoMejorEdad",
          "dependienteHijoMenos23Estudiando",
          "dependienteHijoMas23Discapacitado",
          "dependienteConyuge",
          "dependientePadreOHermano",
        ]) {
          this.caracterizacionForm.get(control)?.setValue(false, {
            emitEvent: false,
          });
        }
      });

    for (const control of [
      "tributario.medicinaPrepagada",
      "tributario.cuentaAfc",
      "tributario.aportesPensionVoluntaria",
    ]) {
      this.personaNaturalForm
        .get(control)
        ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.sincronizarValidadoresTributarios());
    }

    this.personaNaturalForm
      .get("residencia.paisResidencia")
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.sincronizarValidadoresResidencia());

    this.personaNaturalForm
      .get("tributario.resideFiscalmenteColombia")
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((reside) => {
        if (reside !== true) {
          return;
        }
        const colombia = this.catalogosPaso1?.paises.find(
          (pais) => this.normalizar(pais.nombre) === "colombia",
        );
        if (colombia) {
          this.residenciaForm.get("paisResidencia")?.setValue(colombia.id, {
            emitEvent: false,
          });
          this.sincronizarValidadoresResidencia();
        }
      });

    this.personaNaturalForm
      .get("tributario.declaranteRenta")
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.sincronizarValidadoresDeclaracionRenta();
        if (this.declaranteRenta !== true) {
          this.documentosRegistroService.quitar("declaracionRentaArchivo");
        }
      });

    this.enlazarGeografia(
      this.enlaces.departamentosExpedicion,
      "identificacion.paisExpedicion",
    );
    this.enlazarGeografia(
      this.enlaces.ciudadesExpedicion,
      "identificacion.departamentoExpedicion",
    );
    this.personaNaturalForm
      .get("identificacion.ciudadExpedicion")
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.cancelarPrecargaGeografiaExpedicion();
      });
    this.enlazarGeografia(
      this.enlaces.ciudadesResidencia,
      "residencia.departamentoResidencia",
    );
    this.enlazarGeografia(
      this.enlaces.departamentosResidencia,
      "residencia.paisResidencia",
    );
    this.sincronizarValidadoresTributarios();
  }

  private crearEnlace(
    clave: ClaveGeografiaNatural,
    tipo: "D" | "C",
    controlHijo: string,
  ): EnlaceGeografia {
    return { clave, tipo, entrada: new Subject(), ultimoPadre: "", controlHijo };
  }

  private enlazarGeografia(enlace: EnlaceGeografia, controlPadre: string): void {
    this.suscribirEnlace(enlace);
    this.personaNaturalForm
      .get(controlPadre)
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => {
        if (
          controlPadre === "identificacion.paisExpedicion"
          || controlPadre === "identificacion.departamentoExpedicion"
        ) {
          this.cancelarPrecargaGeografiaExpedicion();
        }
        enlace.entrada.next({ id, limpiar: true });
      });
  }

  private cancelarPrecargaGeografiaExpedicion(): void {
    const errorAnterior = this.errorPrecargaCiudadExpedicion;
    this.solicitudGeografiaExpedicion++;
    this.ciudadExpedicionPendiente = undefined;
    this.errorPrecargaCiudadExpedicion = undefined;
    if (errorAnterior !== undefined) {
      if (this.geografia.departamentosExpedicion.error === errorAnterior) {
        this.geografia.departamentosExpedicion.error = null;
      }
      if (this.geografia.ciudadesExpedicion.error === errorAnterior) {
        this.geografia.ciudadesExpedicion.error = null;
      }
    }
  }

  // Cada cambio de padre cancela la consulta anterior (switchMap) para evitar resultados obsoletos.
  private suscribirEnlace(enlace: EnlaceGeografia): void {
    const lista = this.geografia[enlace.clave];
    enlace.entrada
      .pipe(
        tap(({ id, limpiar }) => {
          enlace.ultimoPadre = id;
          lista.opciones = [];
          lista.error = null;
          lista.cargando = false;
          if (limpiar && enlace.controlHijo) {
            this.personaNaturalForm.get(enlace.controlHijo)?.setValue("");
          }
        }),
        switchMap(({ id }) => {
          if (typeof id !== "number") {
            return of(null);
          }
          lista.cargando = true;
          return this.catalogosService.obtenerHijos(id, enlace.tipo).pipe(
            observeOn(asapScheduler),
            catchError(() => {
              lista.error =
                enlace.tipo === "D"
                  ? "No fue posible cargar los departamentos. Intente nuevamente."
                  : "No fue posible cargar las ciudades. Intente nuevamente.";
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((opciones) => {
        lista.cargando = false;
        if (opciones) {
          lista.opciones = opciones;
        }
      });
  }

  private catalogosCaracterizacionNatural(): CatalogosCaracterizacionNatural {
    const paso1 = this.catalogosPaso1;
    const paso2 = this.catalogosPaso2;
    return {
      paises: paso1?.paises ?? [],
      rangoEdad: paso1?.rangoEdad ?? [],
      genero: paso1?.genero ?? [],
      perfilRolPrincipal: paso1?.perfilRolPrincipal ?? [],
      grupoEtnico: paso1?.grupoEtnico ?? [],
      seReconoceComo: paso1?.seReconoceComo ?? [],
      orientacionSexual: paso1?.orientacionSexual ?? [],
      estadoCivil: paso1?.estadoCivil ?? [],
      discapacidad: paso1?.discapacidad ?? [],
      tiposVia: paso1?.tiposVia ?? [],
      tiposInterior: paso1?.tiposInterior ?? [],
      eps: paso2?.eps ?? [],
      afp: paso2?.afp ?? [],
      ccf: paso2?.ccf ?? [],
      canalesContacto: paso1?.canalesContacto ?? [],
    };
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
        const payload = mapearActualizacionDatosBasicosNaturalMid(
          this.personaNaturalForm.getRawValue(),
          this.proveedorPersistido,
        );
        solicitudDominio1 = this.gestionPersonasMidService.actualizarDatosBasicosNatural(
          this.terceroMidId,
          payload,
        );
        this.datosBasicosEsperadosMid = payload;
        operacion = "actualizacion";
      } else {
        const payload = mapearDatosBasicosNaturalMid(
          this.personaNaturalForm.getRawValue(),
        );
        solicitudDominio1 = this.gestionPersonasMidService.registrarDatosBasicosNatural(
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

    const catalogos = this.catalogosCaracterizacionNatural();
    const formulario = this.personaNaturalForm.getRawValue();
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
        const payload = mapearCaracterizacionNaturalMid(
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
          ? this.gestionPersonasMidService.actualizarCaracterizacionNatural(
            terceroId,
            payload,
          )
          : this.gestionPersonasMidService.registrarCaracterizacionNatural(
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
            "NATURAL",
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
            "NATURAL",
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
            const cuentaUnica = cuentas.length === 1 ? cuentas[0]?.Id : undefined;
            const cuentaIdForzada = this.cuentaBancariaEditandoId ?? cuentaUnica;
            const payload = mapearCuentaBancariaNaturalMid(
              this.personaNaturalForm.getRawValue(),
              terceroId,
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

            const caracterizacion = mapearCaracterizacionNaturalMid(
              this.personaNaturalForm.getRawValue(),
              this.catalogosCaracterizacionNatural(),
              "paso2",
              terceroId,
              this.proveedorPersistido,
            );
            const solicitudBanco = operacion === "actualizacion"
              ? this.gestionPersonasMidService.actualizarCuentaBancaria(
                terceroId,
                payload,
              )
              : this.gestionPersonasMidService.registrarCuentaBancaria(payload);
            const solicitud = this.gestionPersonasMidService
              .actualizarCaracterizacionNatural(terceroId, caracterizacion)
              .pipe(
                tap((respuesta) => {
                  if (respuesta.Status === "206") {
                    this.registroParcial = true;
                  }
                }),
                switchMap(() => solicitudBanco),
              );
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
            for (const ruta of [
              "identificacion.primerNombre",
              "identificacion.segundoNombre",
              "identificacion.primerApellido",
              "identificacion.segundoApellido",
              "identificacion.tipoDocumento",
              "identificacion.confirmarTipoDocumento",
              "identificacion.numeroDocumento",
              "identificacion.confirmarNumeroDocumento",
              "identificacion.paisNacimiento",
            ]) {
              this.personaNaturalForm.get(ruta)?.disable({ emitEvent: false });
            }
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
            this.currentStep = siguientePaso;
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

  reintentarGeografia(clave: ClaveGeografiaNatural): void {
    const esExpedicion =
      clave === "departamentosExpedicion" || clave === "ciudadesExpedicion";
    if (esExpedicion && this.ciudadExpedicionPendiente !== undefined) {
      if (this.geografia[clave].cargando || this.estadoPaso1.cargando) {
        return;
      }
      if (
        this.ubicacionesPaso1Error
        || !this.ubicacionesPaso1Cargadas
        || !this.catalogosPaso1
      ) {
        this.geografia.departamentosExpedicion.error = null;
        this.geografia.ciudadesExpedicion.error = null;
        this.geografia.departamentosExpedicion.cargando = true;
        this.geografia.ciudadesExpedicion.cargando = true;
        this.cargarCatalogosPaso1();
      } else {
        this.solicitarRestauracionGeografiaExpedicion(
          this.ciudadExpedicionPendiente,
        );
      }
      return;
    }
    if (
      esExpedicion
      && this.errorPrecargaCiudadExpedicion !== undefined
    ) {
      this.reportarErrorGeografiaExpedicion(
        this.errorPrecargaCiudadExpedicion,
      );
      return;
    }
    const enlace = this.enlaces[clave];
    if (this.geografia[clave].cargando) {
      return;
    }
    if (
      typeof enlace.ultimoPadre !== "number"
      || !Number.isSafeInteger(enlace.ultimoPadre)
      || enlace.ultimoPadre <= 0
    ) {
      return;
    }
    enlace.entrada.next({ id: enlace.ultimoPadre, limpiar: false });
  }

  private ubicacionesPaso1Cargadas = false;
  private tercerosPaso1Cargados = false;

  // Ubicaciones y Terceros se cargan de forma independiente; el reintento solo repite el origen que falló.
  cargarCatalogosPaso1(): void {
    if (this.estadoPaso1.cargando) {
      return;
    }
    this.estadoPaso1 = { cargando: true, error: null };
    const fallos: string[] = [];
    let pendientes = 0;
    const terminar = (): void => {
      pendientes--;
      if (pendientes > 0) {
        return;
      }
      this.estadoPaso1 = {
        cargando: false,
        error: fallos.length
          ? `No fue posible cargar: ${fallos.join(" y ")}. Intente nuevamente.`
          : null,
      };
    };
    const combinar = (parcial: Partial<CatalogosPersonaNaturalPaso1>): void => {
      this.catalogosPaso1 = {
        ...(this.catalogosPaso1 ?? this.catalogosPaso1Vacios()),
        ...parcial,
      };
    };

    if (!this.ubicacionesPaso1Cargadas) {
      pendientes++;
      this.catalogosService
        .obtenerCatalogosUbicacionesPaso1()
        .pipe(observeOn(asapScheduler), takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (catalogos) => {
            this.ubicacionesPaso1Cargadas = true;
            this.ubicacionesPaso1Error = false;
            combinar(catalogos);
            this.cargarGeografiaInicial(catalogos.paises);
            try {
              this.reaplicarConsultaMid();
            } catch (error) {
              this.reportarErrorPrecargaConsulta(error);
            } finally {
              terminar();
            }
          },
          error: () => {
            this.ubicacionesPaso1Error = true;
            fallos.push("países, tipos de vía e interior (Ubicaciones)");
            if (this.ciudadExpedicionPendiente !== undefined) {
              this.geografia.departamentosExpedicion.cargando = false;
              this.geografia.ciudadesExpedicion.cargando = false;
              this.reportarErrorGeografiaExpedicion(
                "No fue posible cargar el catálogo de países para reconstruir la expedición.",
              );
            }
            terminar();
          },
        });
    }

    if (!this.tercerosPaso1Cargados) {
      pendientes++;
      this.catalogosService
        .obtenerCatalogosTercerosPaso1()
        .pipe(observeOn(asapScheduler), takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (catalogos) => {
            this.tercerosPaso1Cargados = true;
            combinar(catalogos);
            this.sincronizarValidadoresCondicionales();
            try {
              this.reaplicarConsultaMid();
            } catch (error) {
              this.reportarErrorPrecargaConsulta(error);
            } finally {
              terminar();
            }
          },
          error: () => {
            fallos.push("catálogos de identificación, caracterización y tributario (Terceros)");
            terminar();
          },
        });
    }

    if (pendientes === 0) {
      this.estadoPaso1 = { cargando: false, error: null };
    }
  }

  private catalogosPaso1Vacios(): CatalogosPersonaNaturalPaso1 {
    return {
      tiposDocumento: [], paises: [], genero: [], perfilRolPrincipal: [],
      rangoEdad: [],
      grupoEtnico: [], seReconoceComo: [], orientacionSexual: [],
      estadoCivil: [], discapacidad: [],
      tiposVia: [], tiposInterior: [], canalesContacto: [],
    };
  }

  cargarCatalogosPaso2(): void {
    if (this.estadoPaso2.cargando) {
      return;
    }
    this.estadoPaso2 = { cargando: true, error: null };
    this.catalogosService
      .obtenerCatalogosPaso2()
      .pipe(observeOn(asapScheduler), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (catalogos) => {
          this.catalogosPaso2 = catalogos;
          this.estadoPaso2 = { cargando: false, error: null };
          try {
            this.reaplicarConsultaMid();
          } catch (error) {
            this.reportarErrorPrecargaConsulta(error);
          }
        },
        error: () => {
          this.estadoPaso2 = {
            cargando: false,
            error:
              "No fue posible cargar los catálogos de afiliaciones y finanzas. Intente nuevamente.",
          };
        },
      });
  }

  cargarCatalogoCiiu(): void {
    if (this.estadoCiiu.cargando) {
      return;
    }
    this.estadoCiiu = { cargando: true, error: null };
    console.info("[CIIU] Carga del catálogo iniciada.");

    this.catalogosService
      .obtenerCatalogoCiiu()
      .pipe(
        timeout(60000),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (catalogo) => {
          this.catalogoCiiu = catalogo;
          this.estadoCiiu = { cargando: false, error: null };
          // Revalida las actividades cargadas cuando llega el catálogo CIIU.
          this.actividadDeclaracionForm?.updateValueAndValidity();
          // El catálogo llega en un callback asíncrono; se fuerza la
          // detección para que el paso 4 salga inmediatamente del estado de
          // carga en cuanto los datos están disponibles.
          this.cdr.detectChanges();
          console.info(
            `[CIIU] Catálogo cargado: ${catalogo.length} actividades.`,
          );
        },
        error: (error: unknown) => {
          this.estadoCiiu = {
            cargando: false,
            error:
              "No fue posible cargar el catálogo de actividades económicas CIIU. Intente nuevamente.",
          };
          this.cdr.detectChanges();
          console.error("[CIIU] Error al cargar el catálogo:", error);
        },
      });
  }

  // Carga listas geográficas que dependen de los valores actuales del formulario.
  private cargarGeografiaInicial(paises: OpcionNatural[]): void {
    const valor = (ruta: string): unknown => this.personaNaturalForm.get(ruta)?.value;
    this.enlaces.departamentosExpedicion.entrada.next({
      id: valor("identificacion.paisExpedicion"),
      limpiar: false,
    });
    this.enlaces.ciudadesExpedicion.entrada.next({
      id: valor("identificacion.departamentoExpedicion"),
      limpiar: false,
    });
    this.enlaces.ciudadesResidencia.entrada.next({
      id: valor("residencia.departamentoResidencia"),
      limpiar: false,
    });
    const colombia = paises.find(
      (pais) => this.normalizar(pais.nombre) === "colombia",
    );
    let paisResidencia = valor("residencia.paisResidencia");
    if (typeof paisResidencia !== "number" && colombia) {
      this.residenciaForm.get("paisResidencia")?.setValue(colombia.id, {
        emitEvent: false,
      });
      paisResidencia = colombia.id;
    }
    this.enlaces.departamentosResidencia.entrada.next({
      id: paisResidencia ?? "",
      limpiar: false,
    });
    if (!colombia && typeof paisResidencia !== "number") {
      this.geografia.departamentosResidencia.error =
        "No se encontró Colombia en el catálogo de países; seleccione el país de residencia.";
    }
    this.sincronizarValidadoresResidencia();
    if (this.ciudadExpedicionPendiente !== undefined) {
      this.solicitarRestauracionGeografiaExpedicion(
        this.ciudadExpedicionPendiente,
      );
    } else if (this.errorPrecargaCiudadExpedicion !== undefined) {
      this.reportarErrorGeografiaExpedicion(
        this.errorPrecargaCiudadExpedicion,
      );
    }
  }

  private solicitarRestauracionGeografiaExpedicion(ciudadId: number): void {
    this.ciudadExpedicionPendiente = ciudadId;
    if (this.ubicacionesPaso1Error) {
      this.reportarErrorGeografiaExpedicion(
        "No fue posible cargar el catálogo geográfico para reconstruir la expedición.",
      );
      return;
    }
    if (!this.ubicacionesPaso1Cargadas || !this.catalogosPaso1) {
      this.ciudadExpedicionPendiente = ciudadId;
      return;
    }
    void this.restaurarGeografiaExpedicion(ciudadId, this.catalogosPaso1.paises);
  }

  private async restaurarGeografiaExpedicion(
    ciudadId: number,
    paises: OpcionNatural[],
  ): Promise<void> {
    const solicitud = ++this.solicitudGeografiaExpedicion;
    this.geografia.departamentosExpedicion.opciones = [];
    this.geografia.ciudadesExpedicion.opciones = [];
    this.geografia.departamentosExpedicion.error = null;
    this.geografia.ciudadesExpedicion.error = null;
    this.geografia.departamentosExpedicion.cargando = true;
    this.geografia.ciudadesExpedicion.cargando = true;
    this.personaNaturalForm.patchValue(
      {
        identificacion: {
          paisExpedicion: "",
          departamentoExpedicion: "",
          ciudadExpedicion: "",
        },
      },
      { emitEvent: false },
    );

    try {
      const departamentoId = await firstValueFrom(
        this.catalogosService.obtenerPadre(ciudadId, "D"),
      );
      if (departamentoId === null) {
        throw new Error("La ciudad no tiene un departamento padre único.");
      }
      const paisId = await firstValueFrom(
        this.catalogosService.obtenerPadre(departamentoId, "P"),
      );
      if (paisId === null || !paises.some((pais) => pais.id === paisId)) {
        throw new Error("No se pudo determinar un país padre único del departamento.");
      }

      const departamentos = await firstValueFrom(
        this.catalogosService.obtenerHijos(paisId, "D"),
      );
      if (!departamentos.some((departamento) => departamento.id === departamentoId)) {
        throw new Error("El departamento no pertenece al país resuelto.");
      }
      const ciudades = await firstValueFrom(
        this.catalogosService.obtenerHijos(departamentoId, "C"),
      );
      if (!ciudades.some((ciudad) => ciudad.id === ciudadId)) {
        throw new Error("La ciudad no pertenece al departamento resuelto.");
      }
      if (solicitud !== this.solicitudGeografiaExpedicion) {
        return;
      }

      this.geografia.departamentosExpedicion.opciones = departamentos;
      this.geografia.ciudadesExpedicion.opciones = ciudades;
      this.geografia.departamentosExpedicion.cargando = false;
      this.geografia.ciudadesExpedicion.cargando = false;
      this.personaNaturalForm.patchValue(
        {
          identificacion: {
            paisExpedicion: paisId,
            departamentoExpedicion: departamentoId,
            ciudadExpedicion: ciudadId,
          },
        },
        { emitEvent: false },
      );
      if (this.ciudadExpedicionPendiente === ciudadId) {
        this.ciudadExpedicionPendiente = undefined;
      }
      this.errorPrecargaCiudadExpedicion = undefined;
    } catch (error) {
      if (solicitud !== this.solicitudGeografiaExpedicion) {
        return;
      }
      console.error(
        "[Ubicaciones] No fue posible reconstruir la ruta de expedición de la ciudad consultada.",
        error,
      );
      this.reportarErrorGeografiaExpedicion(
        "No fue posible determinar de forma única el país, departamento y ciudad de expedición; seleccione la ubicación manualmente.",
      );
    }
  }

  private reportarErrorGeografiaExpedicion(mensaje: string): void {
    this.errorPrecargaCiudadExpedicion = mensaje;
    this.geografia.departamentosExpedicion.cargando = false;
    this.geografia.ciudadesExpedicion.cargando = false;
    this.geografia.departamentosExpedicion.error = mensaje;
    this.geografia.ciudadesExpedicion.error = mensaje;
  }

  private aplicarConsultaPersonaNatural(datos: ProveedorMidMaterializado): void {
    this.datosConsultaMid = datos;
    this.solicitudGeografiaExpedicion++;
    this.ciudadExpedicionPendiente = undefined;
    this.errorPrecargaCiudadExpedicion = undefined;
    const formulario = mapearConsultaPersonaNaturalMid(
      datos,
      this.catalogosCaracterizacionNatural(),
    );
    const identificacion = formulario["identificacion"];
    const ciudadExpedicion =
      identificacion !== null
      && typeof identificacion === "object"
      && !Array.isArray(identificacion)
        ? (identificacion as Record<string, unknown>)["ciudadExpedicion"]
        : undefined;
    this.personaNaturalForm.patchValue(formulario, { emitEvent: false });
    this.personaNaturalForm.patchValue(
      {
        identificacion: {
          paisExpedicion: "",
          departamentoExpedicion: "",
          ciudadExpedicion: "",
        },
      },
      { emitEvent: false },
    );
    if (
      typeof ciudadExpedicion === "number"
      && Number.isSafeInteger(ciudadExpedicion)
      && ciudadExpedicion > 0
    ) {
      this.ciudadExpedicionPendiente = ciudadExpedicion;
      this.solicitarRestauracionGeografiaExpedicion(ciudadExpedicion);
    } else {
      this.reportarErrorGeografiaExpedicion(
        "La consulta no devolvió un Id válido de ciudad de expedición.",
      );
    }
    const departamentoResidencia = this.personaNaturalForm.get(
      "residencia.departamentoResidencia",
    )?.value;
    if (
      typeof departamentoResidencia === "number"
      && Number.isSafeInteger(departamentoResidencia)
      && departamentoResidencia > 0
    ) {
      this.enlaces.ciudadesResidencia.entrada.next({
        id: departamentoResidencia,
        limpiar: false,
      });
    }
    const colombia = this.catalogosPaso1?.paises.find(
      (pais) => this.normalizar(pais.nombre) === "colombia",
    );
    const paisResidencia = this.personaNaturalForm.get(
      "residencia.paisResidencia",
    )?.value;
    const paisResidenciaFinal =
      typeof paisResidencia === "number" ? paisResidencia : colombia?.id;
    if (typeof paisResidenciaFinal === "number") {
      this.enlaces.departamentosResidencia.entrada.next({
        id: paisResidenciaFinal,
        limpiar: false,
      });
    }
    this.sincronizarValidadoresTributarios();
    this.sincronizarValidadoresResidencia();
  }

  private normalizar(texto: unknown): string {
    return typeof texto === "string"
      ? texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
      : "";
  }

  private esRespuestaAfirmativa(valor: unknown): boolean {
    return valor === true;
  }

  private codigoTipoDocumento(id: unknown): string | undefined {
    return this.catalogosPaso1?.tiposDocumento.find((o) => o.id === id)?.codigo;
  }

  regresarARegistroInicial(): void {
    void this.router.navigateByUrl("/proveedores/registro-inicio-persona");
  }

  // =========================================================
  // TEMPORAL: VISTA PREVIA DE LA CONSTANCIA
  // =========================================================
  // Permite revisar el diseño de la constancia desde el paso 4 con datos de
  // ejemplo, sin enviar el registro al MID. Eliminar este bloque y el botón
  // "Ver constancia de ejemplo" cuando ya no se necesite.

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

  private crearResumenEjemplo(): ResumenRadicacionProveedor {
    const ciiu =
      CIIU_PERSONA_NATURAL.find((actividad) => actividad.principal)
      ?? CIIU_PERSONA_NATURAL[0];
    const secundarias = CIIU_PERSONA_NATURAL
      .filter((actividad) => !actividad.principal)
      .map((actividad) => `CIIU ${actividad.codigo} - ${actividad.nombre}`);
    return {
      nombreCompleto: "Carlos Julián González Parra",
      tipoDocumento: "C.C.",
      numeroDocumento: "1.018.472.930",
      ciudadExpedicion: "Bogotá D.C.",
      tipoSolicitante: "Persona Natural - Contratista de Servicios",
      ciiuPrincipal: ciiu
        ? `CIIU ${ciiu.codigo} - ${ciiu.nombre}`
        : "No registrada",
      ciiuSecundarias: secundarias,
      correoPersonal: "cjgonzalezp@udistrital.edu.co",
      correoTesoreria: "pagos.contratos@udistrital.edu.co",
      radicado: "RUPBP-74526255769",
      fechaRadicacion: new Date(),
      hash: null,
      proveedorId: 74526255769,
      parcial: false,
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
              "NATURAL",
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
            this.aplicarConsultaPersonaNatural(this.proveedorPersistido);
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
            && tipoContribuyente !== environment.MID_TIPO_CONTRIBUYENTE_NATURAL
          ) {
            this.estadoMensaje = "El TerceroId de la sesión no es una persona natural";
            this.estadoDetalle =
              "El core_mf entregó un tercero con otro tipo de contribuyente. No se modificó ningún registro.";
            return;
          }
          this.proveedorPersistido = this.normalizarTerceroConsulta(respuesta.Data);
          this.aplicarConsultaPersonaNatural(this.proveedorPersistido);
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
      this.aplicarConsultaPersonaNatural(this.datosConsultaMid);
    }
  }

  /**
   * La precarga de un proveedor existente no debe dejar el formulario en
   * "Cargando catálogos…" si un dato histórico no se puede mapear. Se informa
   * el problema y se permite completar o corregir los datos manualmente.
   */
  private reportarErrorPrecargaConsulta(error: unknown): void {
    const mensaje = error instanceof Error
      ? error.message
      : "Error no identificado al precargar la consulta.";
    console.error("No se pudo precargar la consulta del proveedor:", error);
    this.estadoMensaje = "No se pudo precargar la información del proveedor";
    this.estadoDetalle =
      `${mensaje} Puede completar o corregir los datos manualmente.`;
  }

  ngOnInit(): void {
    this.cargarProveedorPorIdDeRuta();
    this.cargarContextoPersona();
    this.cargarCatalogosPaso1();
    this.cargarCatalogosPaso2();
    this.cargarCatalogoCiiu();
    this.configurarDocumentos();
    this.personaNaturalForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.hayCambiosPendientes = true;
        if (!this.guardando) {
          this.estadoMensaje = "Hay cambios pendientes de guardar";
          this.estadoDetalle = "Los cambios se envían al MID al guardar el paso.";
        }
      });

    this.documentosForm
      .get("aplicaRup")
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.sincronizarValidadorRup());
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
    for (const ruta of [
      "identificacion.primerNombre",
      "identificacion.segundoNombre",
      "identificacion.primerApellido",
      "identificacion.segundoApellido",
      "identificacion.tipoDocumento",
      "identificacion.confirmarTipoDocumento",
      "identificacion.numeroDocumento",
      "identificacion.confirmarNumeroDocumento",
      "identificacion.paisNacimiento",
    ]) {
      this.personaNaturalForm.get(ruta)?.disable({ emitEvent: false });
    }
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
              "NATURAL",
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
            this.aplicarConsultaPersonaNatural(proveedorPersistido);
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

  // =========================================================
  // PASO 3 - DOCUMENTOS
  // =========================================================

  private configurarDocumentos(): void {
    const cambio = this.documentosRegistroService.configurar({
      claveRegistro: `P_NATURAL:${this.referenciaDocumentos}`,
      tipoRegistro: "P_NATURAL",
      proveedorId: this.proveedorMidId,
      tipoDocumentoIdentificacion: this.tipoDocumentoIdentificacion,
      numeroDocumentoIdentificacion: this.referenciaDocumentos,
    });

    if (cambio) {
      ["declaracionRentaArchivo", "rutArchivo", "certificadoRup"].forEach(
        (control) => {
          this.documentosForm.get(control)?.setValue(null, {
            emitEvent: false,
          });
          this.documentosForm.get(control)?.markAsUntouched();
        },
      );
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

    if (this.documentosRegistroService.documento("certificadoRup")) {
      this.documentosForm.patchValue(
        { aplicaRup: "si" },
        { emitEvent: false },
      );
    }

    this.aplicarDocumentosExistentes();
    this.sincronizarValidadorRup();
    this.sincronizarValidadoresDeclaracionRenta();
  }

  private aplicarDocumentosExistentes(): void {
    const controles = [
      "declaracionRentaArchivo",
      "rutArchivo",
      "certificadoRup",
    ];

    for (const control of controles) {
      if (
        control === "declaracionRentaArchivo"
        && this.declaranteRenta !== true
      ) {
        continue;
      }

      const documento = this.documentosRegistroService.documento(control);
      const campo = this.documentosForm.get(control);
      if (!documento || !campo || campo.value instanceof File) {
        continue;
      }

      campo.setValue(documento.nombre as unknown as File, { emitEvent: false });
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

  // =========================================================
  // NAVEGACIÓN
  // =========================================================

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
      this.currentStep === 3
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
    if (!this.validarPasoActual()) {
      this.marcarPasoActualComoTouched();
      this.estadoMensaje = "Revise los campos obligatorios del paso";
      this.estadoDetalle = "No se envió información al MID porque el paso no es válido.";
      return;
    }

    if (this.currentStep === 2) {
      this.configurarDocumentos();
    }

    if (this.currentStep < this.totalSteps) {
      this.guardarPasoActual(true);
    }
  }

  finalizarRegistro(): void {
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
    if (this.personaNaturalForm.invalid) {
      this.personaNaturalForm.markAllAsTouched();
      this.estadoMensaje = "Revise los campos obligatorios del registro";
      this.estadoDetalle =
        "No se envió la radicación porque el formulario tiene campos inválidos.";
      return;
    }

    this.guardarPasoActual(false);
  }

  private guardarActividadDeclaracionMid(): void {
    const terceroId = this.terceroMidId;
    if (terceroId === undefined) {
      this.estadoMensaje = "No se puede guardar la actividad";
      this.estadoDetalle =
        "No se dispone de un TerceroId de la sesión. No se envió la actividad.";
      return;
    }
    let payload;
    try {
      payload = mapearCaracterizacionNaturalMid(
        this.personaNaturalForm.getRawValue(),
        this.catalogosCaracterizacionNatural(),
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
      .actualizarCaracterizacionNatural(terceroId, payload)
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
    if (this.currentStep === 1) {
      this.guardarDatosBasicosMid(avanzar);
      return;
    }
    if (this.currentStep === 2) {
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

    if (this.currentStep === 3) {
      void this.guardarPasoDocumentos(avanzar);
      return;
    }

    if (this.currentStep === 4) {
      this.guardarActividadDeclaracionMid();
      return;
    }

    if (this.currentStep > 4) {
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
        this.currentStep++;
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
              "NATURAL",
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
                mapearConsultaPersonaNaturalMid(proveedorPersistido);
              const payloadPersistido = this.esEdicionProveedor
                ? mapearActualizacionDatosBasicosNaturalMid(
                  formularioPersistido,
                  proveedorPersistido,
                )
                : mapearDatosBasicosNaturalMid(formularioPersistido);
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
                || esperado.AutorizacionGiro !== undefined
              ) {
                throw new Error(
                  "La consulta disponible no permite confirmar ContactoPago o AutorizacionGiro.",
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
              for (const ruta of [
                "identificacion.primerNombre",
                "identificacion.segundoNombre",
                "identificacion.primerApellido",
                "identificacion.segundoApellido",
                "identificacion.tipoDocumento",
                "identificacion.confirmarTipoDocumento",
                "identificacion.numeroDocumento",
                "identificacion.confirmarNumeroDocumento",
                "identificacion.paisNacimiento",
              ]) {
                this.personaNaturalForm.get(ruta)?.disable({ emitEvent: false });
              }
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
              this.currentStep =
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
              "NATURAL",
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
            this.aplicarConsultaPersonaNatural(proveedorPersistido);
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
            this.currentStep++;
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

  /**
   * Sustituye el formulario del paso 4 por la constancia de radicación.
   */
  private prepararConstancia(resultado: ResultadoEnvioMid): void {
    const resumen = this.construirResumenRadicacion(resultado);
    this.resumenRadicacion = resumen;
    this.registroCompletado = true;
    /*
     * La constancia se pinta desde una continuación async; forzamos la
     * detección para mostrarla sin exigir otra interacción del usuario.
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
    const valores = this.personaNaturalForm.getRawValue() as Record<
      string,
      Record<string, unknown> | undefined
    >;
    const identificacion = valores["identificacion"] ?? {};
    const finanzas = valores["afiliacionesFinanzas"] ?? {};
    const contacto = valores["contacto"] ?? {};

    const nombreCompleto = [
      identificacion["primerNombre"],
      identificacion["segundoNombre"],
      identificacion["primerApellido"],
      identificacion["segundoApellido"],
    ]
      .map((parte) => String(parte ?? "").trim())
      .filter(Boolean)
      .join(" ");

    const actividadDeclaracion = valores["actividadDeclaracion"] ?? {};
    const idsCiiu = Array.isArray(actividadDeclaracion["actividadesCiiu"])
      ? actividadDeclaracion["actividadesCiiu"]
      : [];
    const principalId = actividadDeclaracion["actividadCiiuPrincipalId"];
    const seleccionadas = (idsCiiu as unknown[])
      .map((id) =>
        this.catalogoCiiu.find(
          (opcion) => String(opcion.id) === String(id),
        ),
      )
      .filter((opcion): opcion is OpcionNatural => opcion !== undefined);
    const principal =
      seleccionadas.find(
        (opcion) => String(opcion.id) === String(principalId),
      )
      ?? seleccionadas[0];
    const secundarias = seleccionadas
      .filter((opcion) => opcion.id !== principal?.id)
      .map((opcion) => this.etiquetaCiiu(opcion));
    const idRadicado = resultado.terceroId ?? resultado.proveedorId;

    return {
      nombreCompleto: nombreCompleto || "Sin nombre registrado",
      tipoDocumento: this.nombreTipoDocumento(identificacion["tipoDocumento"]),
      numeroDocumento: String(
        identificacion["numeroDocumento"] ?? "",
      ).trim(),
      ciudadExpedicion: this.nombreCiudadExpedicion(
        identificacion["ciudadExpedicion"],
      ),
      tipoSolicitante: this.nombreTipoSolicitante(
        identificacion["perfilRolPrincipal"],
      ),
      ciiuPrincipal: principal
        ? this.etiquetaCiiu(principal)
        : "No registrada",
      ciiuSecundarias: secundarias,
      correoPersonal: String(contacto["correoElectronico"] ?? "").trim(),
      correoTesoreria: String(
        finanzas["correoNotificacionesTesoreria"] ?? "",
      ).trim(),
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

  private nombreTipoDocumento(valor: unknown): string {
    const opcion = this.catalogosPaso1?.tiposDocumento.find(
      (tipo) => String(tipo.id) === String(valor),
    );
    return opcion?.nombre ?? this.codigoTipoDocumento(valor) ?? "Documento";
  }

  private nombreCiudadExpedicion(valor: unknown): string {
    return (
      this.geografia.ciudadesExpedicion.opciones.find(
        (ciudad) => String(ciudad.id) === String(valor),
      )?.nombre ?? ""
    );
  }

  private nombreTipoSolicitante(valor: unknown): string {
    const nombre = this.catalogosPaso1?.perfilRolPrincipal
      .find((perfil) => String(perfil.id) === String(valor))
      ?.nombre?.trim();
    if (!nombre) {
      return "Persona Natural";
    }
    return nombre.toLowerCase().includes("persona natural")
      ? nombre
      : `Persona Natural - ${nombre}`;
  }

  private etiquetaCiiu(opcion: OpcionNatural): string {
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

  regresar(): void {
    if (!this.guardando && this.currentStep > 1) {
      this.currentStep--;
    }
  }

  irAlPaso(paso: number): void {
    if (this.guardando || paso < 1 || paso > this.totalSteps) {
      return;
    }
    if (paso < this.currentStep) {
      this.currentStep = paso;
      if (paso === 3) {
        this.configurarDocumentos();
      }
      return;
    }

    if (paso > this.currentStep) {
      this.continuar();
    }
  }

  // =========================================================
  // VALIDACIÓN DE PASOS
  // =========================================================

  private validarPasoActual(): boolean {
    switch (this.currentStep) {
      case 1:
        return this.validarPasoUno();

      case 2:
        return this.afiliacionesFinanzasForm.valid;

      case 3:
        return this.documentosForm.valid;

      case 4:
        return this.actividadDeclaracionForm.valid;

      default:
        return false;
    }
  }

  private validarPasoUno(): boolean {
    const gruposPasoUno = [
      "identificacion",
      "caracterizacion",
      "experiencia",
      "tributario",
      "residencia",
      "contacto",
    ];

    return gruposPasoUno.every(
      (nombreGrupo) =>
        this.personaNaturalForm.get(nombreGrupo)?.valid ?? false,
    );
  }

  /**
   * Exige al menos una actividad CIIU y que la principal esté dentro de la
   * selección. Los IDs viven en el formulario porque el paso 4 los administra.
   */
  private validarCiiu(group: AbstractControl): ValidationErrors | null {
    const seleccion = group.get("actividadesCiiu")?.value;
    const principal = group.get("actividadCiiuPrincipalId")?.value;
    const ids: unknown[] = Array.isArray(seleccion) ? seleccion : [];

    if (ids.length === 0) {
      return { ciiuSinActividades: true };
    }

    // Cuando el catálogo ya cargó, la selección debe seguir existiendo en él.
    if (this.catalogoCiiu.length > 0) {
      const existentes = new Set(this.catalogoCiiu.map((opcion) => opcion.id));
      if (ids.some((id) => !existentes.has(Number(id)))) {
        return { ciiuNoDisponible: true };
      }
    }

    if (!principal || !ids.includes(principal)) {
      return { ciiuSinPrincipal: true };
    }
    return null;
  }

  private marcarPasoActualComoTouched(): void {
    switch (this.currentStep) {
      case 1:
        this.marcarGruposPasoUnoComoTouched();
        break;

      case 2:
        this.afiliacionesFinanzasForm.markAllAsTouched();
        break;

      case 3:
        this.documentosForm.markAllAsTouched();
        break;

      case 4:
        this.actividadDeclaracionForm.markAllAsTouched();
        break;
    }
  }

  private marcarGruposPasoUnoComoTouched(): void {
    const gruposPasoUno = [
      "identificacion",
      "caracterizacion",
      "experiencia",
      "tributario",
      "residencia",
      "contacto",
    ];

    gruposPasoUno.forEach((nombreGrupo) => {
      this.personaNaturalForm
        .get(nombreGrupo)
        ?.markAllAsTouched();
    });
  }

  // =========================================================
  // ARCHIVOS
  // =========================================================

  seleccionarArchivo(
    controlName: string,
    event: Event,
  ): void {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0] ?? null;

    const control = this.documentosForm.get(controlName);

    if (!control) {
      return;
    }

    control.setValue(archivo);
    control.markAsTouched();
    control.updateValueAndValidity();
  }

  obtenerNombreArchivo(controlName: string): string {
    const archivo = this.documentosForm.get(controlName)
      ?.value as File | null;

    return archivo?.name ?? "Ningún archivo seleccionado";
  }

  visualizarArchivo(controlName: string): void {
    const archivo = this.documentosForm.get(controlName)
      ?.value as File | null;

    if (!archivo) {
      return;
    }

    const url = URL.createObjectURL(archivo);

    window.open(url, "_blank");

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 60000);
  }

  descargarArchivo(controlName: string): void {
    const archivo = this.documentosForm.get(controlName)
      ?.value as File | null;

    if (!archivo) {
      return;
    }

    const url = URL.createObjectURL(archivo);
    const enlace = document.createElement("a");

    enlace.href = url;
    enlace.download = archivo.name;
    enlace.click();

    URL.revokeObjectURL(url);
  }

  private sincronizarValidadoresDocumento(): void {
    const numeroDocumento = this.personaNaturalForm.get(
      "identificacion.numeroDocumento",
    );

    const confirmarNumeroDocumento = this.personaNaturalForm.get(
      "identificacion.confirmarNumeroDocumento",
    );

    numeroDocumento?.setValidators([
      Validators.required,
      validarNumeroDocumentoNatural,
    ]);

    confirmarNumeroDocumento?.setValidators([
      Validators.required,
      validarNumeroDocumentoNatural,
    ]);

    numeroDocumento?.updateValueAndValidity({
      emitEvent: false,
    });

    confirmarNumeroDocumento?.updateValueAndValidity({
      emitEvent: false,
    });
  }

  private sincronizarValidadoresCondicionales(): void {
    this.sincronizarValidadoresDocumento();
    this.sincronizarValidadoresDeclaracionRenta();
    this.sincronizarValidadorRup();

    const tieneHijos = this.personaNaturalForm.get(
      "caracterizacion.tieneHijos",
    )?.value;
    const numeroHijos = this.personaNaturalForm.get(
      "caracterizacion.numeroHijos",
    );

    if (this.esRespuestaAfirmativa(tieneHijos)) {
      numeroHijos?.setValidators([
        Validators.required,
        Validators.min(0),
        Validators.pattern(/^\d+$/),
      ]);
    } else {
      numeroHijos?.clearValidators();
      numeroHijos?.setValue("", { emitEvent: false });
    }

    numeroHijos?.updateValueAndValidity({ emitEvent: false });
  }

  private sincronizarValidadoresTributarios(): void {
    const medicina = this.tributarioForm.get("medicinaPrepagada")?.value === true;
    const afc = this.tributarioForm.get("cuentaAfc")?.value === true;
    const pension = this.tributarioForm.get("aportesPensionVoluntaria")?.value === true;
    this.aplicarRequerido("tributario.valorUvtPrepagada", medicina);
    this.aplicarRequerido("tributario.interesViviendaAfc", afc);
    this.aplicarRequerido("tributario.valorAfc", afc);
    this.aplicarRequerido("tributario.valorPensionVoluntaria", pension);
  }

  private sincronizarValidadoresResidencia(): void {
    if (!this.catalogosPaso1) {
      return;
    }
    const colombia = this.esPaisColombia(
      this.residenciaForm.get("paisResidencia")?.value,
    );
    for (const control of [
      "departamentoResidencia",
      "ciudadMunicipioResidencia",
      "via",
      "detalleVia",
      "numeroCruce",
      "placaPuerta",
    ]) {
      this.aplicarRequerido(`residencia.${control}`, colombia);
    }
    this.aplicarRequerido("residencia.direccionExterior", !colombia);
  }

  /** true cuando el país de residencia seleccionado es Colombia. */
  get esResidenciaColombia(): boolean {
    return this.esPaisColombia(
      this.residenciaForm.get("paisResidencia")?.value,
    );
  }

  private esPaisColombia(id: unknown): boolean {
    const pais = this.catalogosPaso1?.paises.find(
      (opcion) => opcion.id === Number(id),
    );
    return !!pais && this.normalizar(pais.nombre) === "colombia";
  }

  private aplicarRequerido(ruta: string, requerido: boolean): void {
    const control = this.personaNaturalForm.get(ruta);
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

  /**
   * Exige el certificado RUP solo cuando el proveedor indicó que aplica.
   * El control conserva el contrato "si"/"no" del paso 3.
   */
  private sincronizarValidadorRup(): void {
    const aplica = this.documentosForm.get("aplicaRup")?.value === "si";
    const control = this.documentosForm.get("certificadoRup");
    if (!control) {
      return;
    }

    if (aplica) {
      control.setValidators([Validators.required]);
      const existente = this.documentosRegistroService.documento(
        "certificadoRup",
      );
      if (existente && !(control.value instanceof File)) {
        control.setValue(existente.nombre as unknown as File, {
          emitEvent: false,
        });
      }
    } else {
      control.clearValidators();
    }
    control.updateValueAndValidity({ emitEvent: false });
  }

  /**
   * Exige el adjunto de la declaración de renta solo si el paso 1 indicó que
   * la persona es declarante. La pregunta no se duplica en el paso 3.
   */
  private sincronizarValidadoresDeclaracionRenta(): void {
    const declarante = this.personaNaturalForm.get(
      "tributario.declaranteRenta",
    )?.value;
    const adjunto = this.documentosForm.get("declaracionRentaArchivo");
    if (!adjunto) {
      return;
    }

    if (declarante === true) {
      adjunto.setValidators([Validators.required]);
      const existente = this.documentosRegistroService.documento(
        "declaracionRentaArchivo",
      );
      if (existente && !(adjunto.value instanceof File)) {
        adjunto.setValue(existente.nombre as unknown as File, {
          emitEvent: false,
        });
      }
    } else {
      adjunto.clearValidators();
      adjunto.setValue(null, { emitEvent: false });
    }
    adjunto.updateValueAndValidity({ emitEvent: false });
  }

  // =========================================================
  // VALIDADORES
  // =========================================================

  private camposCoinciden(
    campoPrincipal: string,
    campoConfirmacion: string,
  ): ValidatorFn {
    return (
      control: AbstractControl,
    ): ValidationErrors | null => {
      const valorPrincipal =
        control.get(campoPrincipal)?.value;

      const valorConfirmacion =
        control.get(campoConfirmacion)?.value;

      if (!valorPrincipal || !valorConfirmacion) {
        return null;
      }

      return valorPrincipal === valorConfirmacion
        ? null
        : {
            camposNoCoinciden: {
              campoPrincipal,
              campoConfirmacion,
            },
          };
    };
  }
}