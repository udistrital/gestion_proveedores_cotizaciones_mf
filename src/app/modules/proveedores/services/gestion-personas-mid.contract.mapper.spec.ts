import {
  mapearActualizacionDatosBasicosJuridicaMid,
  mapearActualizacionDatosBasicosNaturalMid,
  mapearCuentaBancariaJuridicaMid,
  mapearCuentaBancariaNaturalMid,
  mapearDatosBasicosJuridicaMid,
  mapearDatosBasicosNaturalMid,
} from "./gestion-personas-mid.contract.mapper";

describe("mapeos del contrato de proveedores MID", () => {
  it("mapea los datos básicos naturales al esquema documentado", () => {
    expect(mapearDatosBasicosNaturalMid({
      identificacion: {
        primerNombre: " Ana ",
        segundoNombre: "",
        primerApellido: "Pérez",
        segundoApellido: "",
        numeroDocumento: "001234",
        tipoDocumento: "3",
        fechaNacimiento: "1990-05-10",
        paisNacimiento: "149",
        ciudadExpedicion: 149,
        fechaExpedicion: "2010-01-01",
      },
    })).toEqual({
      DatosBasicos: {
        PrimerNombre: "Ana",
        SegundoNombre: "",
        PrimerApellido: "Pérez",
        SegundoApellido: "",
        FechaNacimiento: "1990-05-10T00:00:00Z",
        LugarOrigen: 149,
        TipoContribuyenteId: 1,
      },
      DatosIdentificacion: {
        Numero: "001234",
        TipoDocumentoId: 3,
        CiudadExpedicion: 149,
        FechaExpedicion: "2010-01-01T00:00:00Z",
      },
    });
  });

  it("mapea el NIT y DV jurídicos al esquema documentado", () => {
    expect(mapearDatosBasicosJuridicaMid({
      razonSocial: "ACME S.A.S.",
      nit: "900123456",
      digitoVerificacion: "7",
    })).toEqual({
      DatosBasicos: {
        RazonSocial: "ACME S.A.S.",
        TipoContribuyenteId: 2,
      },
      DatosIdentificacion: {
        Numero: "900123456",
        TipoDocumentoId: 7,
        DigitoVerificacion: 7,
      },
    });
  });

  it("usa la identificación activa de menor Id en las actualizaciones PN y PJ", () => {
    const proveedorConIdentificaciones = {
      Tercero: {
        DatosIdentificacion: [
          {
            Id: 25,
            Numero: "900123457",
            TipoDocumentoId: 7,
            DigitoVerificacion: 8,
            Activo: true,
          },
          {
            Id: 12,
            Numero: "900123456",
            TipoDocumentoId: 7,
            DigitoVerificacion: 7,
            Activo: true,
          },
          {
            Id: 3,
            Numero: "900000000",
            TipoDocumentoId: 7,
            DigitoVerificacion: 1,
            Activo: false,
          },
        ],
      },
    };

    const natural = mapearActualizacionDatosBasicosNaturalMid({
      identificacion: {
        primerNombre: "Ana",
        segundoNombre: "",
        primerApellido: "Pérez",
        segundoApellido: "",
      },
    }, proveedorConIdentificaciones);
    const juridica = mapearActualizacionDatosBasicosJuridicaMid({
      razonSocial: "ACME S.A.S.",
      digitoVerificacion: "7",
    }, proveedorConIdentificaciones);

    expect(natural.DatosIdentificacion).toMatchObject({
      Numero: "900123456",
      TipoDocumentoId: 7,
    });
    expect(juridica.DatosIdentificacion).toMatchObject({
      Numero: "900123456",
      TipoDocumentoId: 7,
    });
  });

  it("bloquea las actualizaciones si no hay identificación activa verificable", () => {
    const proveedorSinIdentificacionActiva = {
      Tercero: {
        DatosIdentificacion: [
          { Id: 9, Numero: "900123456", TipoDocumentoId: 7, Activo: false },
        ],
      },
    };

    expect(() => mapearActualizacionDatosBasicosNaturalMid({
      identificacion: {
        primerNombre: "Ana",
        segundoNombre: "",
        primerApellido: "Pérez",
        segundoApellido: "",
      },
    }, proveedorSinIdentificacionActiva)).toThrow("Activo=true");
    expect(() => mapearActualizacionDatosBasicosJuridicaMid({
      razonSocial: "ACME S.A.S.",
      digitoVerificacion: "7",
    }, proveedorSinIdentificacionActiva)).toThrow("Activo=true");
  });

  it("mapea cuentas y contacto de pago naturales y jurídicos", () => {
    expect(mapearCuentaBancariaNaturalMid({
      afiliacionesFinanzas: {
        entidadBancaria: 7,
        tipoCuenta: 1,
        numeroCuentaBancaria: "123456789",
        capitalAutorizadoPatrimonio: "1000000",
        correoNotificacionesTesoreria: "pagos@example.co",
        autorizacionGiro: false,
      },
    }, 101)).toEqual({
      TerceroId: 101,
      CuentaBancaria: [{
        EntidadBancariaId: 7,
        TipoCuentaId: 1,
        NumeroCuenta: "123456789",
        MontoCapitalAutorizado: 1000000,
      }],
      ContactoPago: { ValorEspecifico: "pagos@example.co" },
      AutorizacionGiro: false,
    });

    expect(mapearCuentaBancariaJuridicaMid({
      banco: 7,
      tipoCuenta: 1,
      numeroCuenta: "123456789",
      capitalAutorizado: "1000000",
      correoPagos: "pagos@example.co",
    }, 101, "INDIVIDUAL_PRINCIPAL")).toMatchObject({
      TerceroId: 101,
      ContactoPago: { ValorEspecifico: "pagos@example.co" },
      TipoConformacionCuenta: "INDIVIDUAL_PRINCIPAL",
    });
  });

  it("rechaza datos bancarios incompatibles con el contrato", () => {
    expect(() => mapearCuentaBancariaJuridicaMid({
      banco: 7,
      tipoCuenta: 1,
      numeroCuenta: "123456789",
      capitalAutorizado: "-1",
      correoPagos: "pagos@example.co",
    }, 101, "INDIVIDUAL_PRINCIPAL")).toThrow("MontoCapitalAutorizado");

    expect(() => mapearCuentaBancariaJuridicaMid({
      banco: 7,
      tipoCuenta: 1,
      numeroCuenta: "123456789",
      capitalAutorizado: "1000",
      correoPagos: "pagos@example.co",
    }, 101, "TIPO_DESCONOCIDO")).toThrow("tipo de conformación");
  });
});
