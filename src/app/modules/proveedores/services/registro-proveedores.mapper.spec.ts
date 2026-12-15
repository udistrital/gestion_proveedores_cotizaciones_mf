/// <reference types="jest" />

import {
  mapearCaracterizacionJuridicaMid,
  mapearCaracterizacionNaturalMid,
  type CatalogosCaracterizacionJuridica,
  type CatalogosCaracterizacionNatural,
} from "./gestion-personas-caracterizacion.mapper";
import { mapearConsultaPersonaNaturalMid } from "./gestion-personas-mid.mapper";
import { mapearDatosBasicosJuridicaMid } from "./gestion-personas-mid.contract.mapper";

const opcion = (id: number, codigo: string, nombre = codigo) => ({ id, codigo, nombre });

const catalogosNatural: CatalogosCaracterizacionNatural = {
  paises: [opcion(48, "CO", "Colombia"), opcion(96, "NL", "Países Bajos")],
  genero: [opcion(1, "MASCULINO")],
  perfilRolPrincipal: [opcion(24, "PROFESIONAL")],
  grupoEtnico: [opcion(1, "NO APLICA")],
  seReconoceComo: [opcion(1, "CISGENERO")],
  orientacionSexual: [opcion(1, "HETEROSEXUAL")],
  estadoCivil: [opcion(1, "SOLTERO")],
  discapacidad: [opcion(1, "NO APLICA")],
  tiposVia: [opcion(1, "CALLE", "Calle")],
  tiposInterior: [opcion(2, "ALMACEN", "Almacén")],
  eps: [opcion(458, "EPS")],
  afp: [opcion(7356, "AFP")],
  ccf: [opcion(7358, "CCF")],
  canalesContacto: [opcion(1, "EMAIL"), opcion(2, "TEL_MOVIL"), opcion(3, "TEL_FIJO")],
};

const formularioNatural: Record<string, unknown> = {
  identificacion: {
    primerApellido: "RINCON", segundoApellido: "VILLALBA",
    primerNombre: "MARIO", segundoNombre: "ARTURO",
    tipoDocumento: 3, numeroDocumento: "80374502", dv: "1",
    fechaExpedicion: "2010-06-15", paisExpedicion: 48,
    departamentoExpedicion: 260, ciudadExpedicion: 824,
    fechaNacimiento: "1972-10-30", genero: 1, paisNacimiento: 48,
    perfilRolPrincipal: 24,
  },
  caracterizacion: {
    grupoEtnico: 1, seReconoceComo: 1, orientacionSexual: 1,
    esMigrante: false, victimaConflictoArmado: false,
    tieneHijos: false, numeroHijos: "", esCabezaFamilia: false,
    esPep: false, personasACargo: true, estadoCivil: 1, discapacidad: 1,
    dependienteHijoMejorEdad: true,
    dependienteHijoMenos23Estudiando: false,
    dependienteHijoMas23Discapacitado: false,
    dependienteConyuge: true,
    dependientePadreOHermano: false,
  },
  experiencia: { experienciaLaboralTotal: "120", experienciaProfesional: "60" },
  tributario: {
    declaranteRenta: true, medicinaPrepagada: true, valorUvtPrepagada: "10",
    cuentaAfc: true, interesViviendaAfc: "0.05", valorAfc: "100000",
    responsableIva: false, resideFiscalmenteColombia: true,
    aportesPensionVoluntaria: true, valorPensionVoluntaria: "200000",
  },
  residencia: {
    paisResidencia: 48, departamentoResidencia: 260,
    ciudadMunicipioResidencia: 824, via: 1, detalleVia: "45",
    numeroCruce: "26", placaPuerta: "85", interior1: 2,
    detalleInterior: "Apto 101", direccionExterior: "",
  },
  contacto: {
    correoElectronico: "e2e@example.com",
    confirmarCorreoElectronico: "e2e@example.com",
    telefonoCelular: "3001234567", otroContacto: "6013239300",
    extensionTelefonica: "104", sitioWebPortafolio: "https://example.com",
    contactoEmergencia: "Contacto E2E",
    telefonoContactoEmergencia: "3158901234",
  },
  afiliacionesFinanzas: {
    pensionadoAsignacionRetiro: false, eps: 458, afp: 7356, ccf: 7358,
    entidadBancaria: 1, tipoCuenta: 2, numeroCuentaBancaria: "1234567890",
    correoNotificacionesTesoreria: "pagos@example.com",
    autorizacionGiro: true, capitalAutorizadoPatrimonio: "0",
  },
  documentos: { aplicaRup: "si" },
  actividadDeclaracion: {
    actividadesCiiu: [7516], actividadCiiuPrincipalId: 7516,
    portafolioCapacidadEntrega: "<p>Portafolio</p>",
    consentimientoExpreso: true,
  },
};

const catalogosJuridica: CatalogosCaracterizacionJuridica = {
  paises: [opcion(48, "CO", "Colombia"), opcion(96, "NL", "Países Bajos")],
  procedencia: [opcion(470, "EX_SIN_DOM")],
  tipoConformacionLegal: [opcion(8416, "SAS")],
  regimenContributivo: [opcion(8392, "COMUN_ORDINARIO")],
  cargo: [opcion(24, "PROFESIONAL")],
  tipoDocumento: [opcion(3, "CC")],
  tipoVia: [opcion(1, "CALLE", "Calle")],
  tipoInterior: [opcion(2, "ALMACEN", "Almacén")],
  canalesContacto: [opcion(1, "EMAIL"), opcion(2, "TEL_MOVIL"), opcion(3, "TEL_FIJO")],
};

const formularioJuridico: Record<string, unknown> = {
  nit: "900123456", digitoVerificacion: "7", nitConfirmacion: "900123456",
  procedencia: 470, paisOrigen: 96, departamentoOrigen: null,
  ciudadOrigen: null, codigoPostal: "1011AB", paisDomicilio: 96,
  tipoConformacionLegal: 8416, razonSocial: "ACME B.V.",
  tipoDocumentoRepresentante: 3, documentoRepresentante: "80374502",
  cargoRepresentante: 24, primerApellido: "RINCON",
  segundoApellido: "VILLALBA", primerNombre: "MARIO",
  segundoNombre: "ARTURO", regimenContributivo: 8392,
  sujetoRetencion: true, agenteRetenedor: false, responsableIca: true,
  responsableIva: true, clasificacionPyme: true,
  registroMercantilActivo: true, exclusividadImportacion: false,
  calidadGranContribuyente: "NO", departamento: null, ciudad: null,
  tipoVia: null, detalleVia: "", numeroCruce: "", placaPuerta: "",
  interiorTipo: null, detalleInterior: "",
  direccionExterior: "Calle 123 # 45, Amsterdam",
  correoNotificaciones: "notificaciones@example.com",
  correoNotificacionesConfirmacion: "notificaciones@example.com",
  extension: "", telefonoAlterno: "3001234567",
  sitioWeb: "https://example.com", contactoComercial: "Asesor",
  telefonoAsesor: "3001234568", tieneRup: true,
  actividadesCiiu: [7516], actividadCiiuPrincipalId: 7516,
  descripcionServicios: "<p>Portafolio</p>", aceptaTratamiento: true,
};

describe("auditoría de mappers de registro", () => {
  it("mapea los campos tributarios y dependientes del natural", () => {
    const natural = mapearCaracterizacionNaturalMid(
      formularioNatural,
      catalogosNatural,
      "paso1",
      6635,
    );
    expect(natural.ProveedorNatural).toMatchObject({
      ValorUvtPrepagada: 10,
      InteresViviendaAfc: 0.05,
      ValorAfc: 100000,
      ValorPensionVoluntaria: 200000,
      DependienteHijoMejorEdad: true,
      DependienteConyuge: true,
      DependienteHijoMenos23Estudiando: false,
    });
    const direccion = natural.InfoComplementariaTercero?.find(
      (item) => item.CodigoInfoComplementaria === "DIRECCIÓN",
    );
    expect(direccion?.Dato).toMatchObject({ PaisId: 48, EsExterior: false });
  });

  it("rehidrata los nuevos campos del natural", () => {
    const consulta = mapearConsultaPersonaNaturalMid(
      {
        Tercero: {
          DatosIdentificacion: [
            {
              Id: 1,
              Numero: "80374502",
              TipoDocumentoId: 3,
              Activo: true,
              CiudadExpedicion: 824,
              FechaExpedicion: "2010-06-15",
            },
          ],
        },
        ProveedorNatural: {
          PaisNacimientoId: 48,
          MedicinaPrepagada: true,
          ValorUvtPrepagada: 10,
          InteresViviendaAfc: 0.05,
          ValorAfc: 100000,
          DependienteHijoMejorEdad: true,
          DependienteConyuge: true,
          Pensionado: false,
          ResponsableIva: false,
          ResideColombia: true,
          PensionVoluntaria: true,
          ValorPensionVoluntaria: 200000,
          ExperienciaLaboral: 120,
          ExperienciaProfesional: 60,
        },
        InfoComplementariaTercero: [],
      },
      catalogosNatural,
    );
    expect(consulta["tributario"]).toMatchObject({
      valorUvtPrepagada: 10,
      interesViviendaAfc: 0.05,
      valorAfc: 100000,
      valorPensionVoluntaria: 200000,
    });
    expect(consulta["caracterizacion"]).toMatchObject({
      dependienteHijoMejorEdad: true,
      dependienteConyuge: true,
    });
  });

  it("mapea origen, domicilio exterior y APLICA_RUP jurídico", () => {
    const juridica = mapearCaracterizacionJuridicaMid(
      formularioJuridico,
      catalogosJuridica,
      "paso1",
      320522,
    );
    expect(juridica.ProveedorJuridico).toMatchObject({
      PaisOrigenId: 96,
      CodigoPostal: "1011AB",
    });
    expect(juridica.ProveedorJuridico?.CiudadOrigenId).toBe(0);
    const direccion = juridica.InfoComplementariaTercero?.find(
      (item) => item.CodigoInfoComplementaria === "DIRECCIÓN",
    );
    expect(direccion?.Dato).toEqual({
      PaisId: 96,
      EsExterior: true,
      Direccion: "Calle 123 # 45, Amsterdam",
    });

    const paso4 = mapearCaracterizacionJuridicaMid(
      formularioJuridico,
      catalogosJuridica,
      "paso4",
      320522,
    );
    expect(paso4.InfoComplementariaTercero).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          CodigoInfoComplementaria: "APLICA_RUP",
          CodigoGrupoInfoComplementaria: "PROVEEDOR_JURIDICO",
          Dato: true,
        }),
      ]),
    );

    const basicos = mapearDatosBasicosJuridicaMid(formularioJuridico);
    expect(basicos.DatosBasicos.LugarOrigen).toBe(96);
  });

  it("mantiene la ciudad de origen nacional y su dirección DIAN", () => {
    const nacional = mapearCaracterizacionJuridicaMid(
      {
        ...formularioJuridico,
        procedencia: 468,
        paisOrigen: 48,
        paisDomicilio: 48,
        departamento: 260,
        ciudad: 824,
        tipoVia: 1,
        detalleVia: "10",
        numeroCruce: "20",
        placaPuerta: "30",
        direccionExterior: "",
      },
      {
        ...catalogosJuridica,
        procedencia: [opcion(468, "NACIONAL")],
      },
      "paso1",
      320522,
    );
    expect(nacional.ProveedorJuridico).toMatchObject({
      PaisOrigenId: 48,
      CiudadOrigenId: 824,
    });
    const direccion = nacional.InfoComplementariaTercero?.find(
      (item) => item.CodigoInfoComplementaria === "DIRECCIÓN",
    );
    expect(direccion?.Dato).toMatchObject({
      PaisId: 48,
      EsExterior: false,
      CiudadId: 824,
      ViaId: 1,
    });
  });
});
