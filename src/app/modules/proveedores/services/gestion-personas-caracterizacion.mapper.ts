import {
  ActividadEconomicaProveedorMidInput,
  ContactoMid,
  ContactoProveedorMidInput,
  InfoComplementariaTerceroMidInput,
  PerfilProveedorMidInput,
  ProveedorJuridicoMidInput,
  ProveedorMidMaterializado,
  ProveedorNaturalMidInput,
  RegistroCaracterizacionJuridicaMid,
  RegistroCaracterizacionNaturalMid,
  RepresentanteMidInput,
} from "./gestion-personas-mid.models";

type Registro = Record<string, unknown>;

export interface OpcionCaracterizacion {
  id: number;
  nombre: string;
  codigo?: string;
}

export interface CatalogosCaracterizacionNatural {
  paises: OpcionCaracterizacion[];
  genero: OpcionCaracterizacion[];
  perfilRolPrincipal: OpcionCaracterizacion[];
  grupoEtnico: OpcionCaracterizacion[];
  rangoEdad?: OpcionCaracterizacion[];
  seReconoceComo: OpcionCaracterizacion[];
  orientacionSexual: OpcionCaracterizacion[];
  estadoCivil: OpcionCaracterizacion[];
  discapacidad: OpcionCaracterizacion[];
  tiposVia: OpcionCaracterizacion[];
  tiposInterior: OpcionCaracterizacion[];
  eps: OpcionCaracterizacion[];
  afp: OpcionCaracterizacion[];
  ccf: OpcionCaracterizacion[];
  canalesContacto: OpcionCaracterizacion[];
}

export interface CatalogosCaracterizacionJuridica {
  paises: OpcionCaracterizacion[];
  procedencia: OpcionCaracterizacion[];
  tipoConformacionLegal: OpcionCaracterizacion[];
  regimenContributivo: OpcionCaracterizacion[];
  cargo: OpcionCaracterizacion[];
  tipoDocumento: OpcionCaracterizacion[];
  tipoVia: OpcionCaracterizacion[];
  tipoInterior: OpcionCaracterizacion[];
  canalesContacto: OpcionCaracterizacion[];
}

export type SeccionCaracterizacionNatural = "paso1" | "paso2" | "paso4";
export type SeccionCaracterizacionJuridica = "paso1" | "paso4";

const CANALES_EMAIL = ["EMAIL", "CORREO", "CORREO_ELECTRONICO"];
const CANALES_TEL_MOVIL = [
  "TEL_MOVIL",
  "CELULAR",
  "MOVIL",
  "MÓVIL",
  "TELEFONO",
  "TELÉFONO",
];
const CANALES_TEL_FIJO = [
  "TEL_FIJO",
  "TELEFONO",
  "TELÉFONO",
  "TEL_MOVIL",
];


export const TIPOS_CONFORMACION_CUENTA: OpcionCaracterizacion[] = [
  { id: 1, nombre: "Individual / Principal", codigo: "INDIVIDUAL_PRINCIPAL" },
  { id: 2, nombre: "Conjunta / Mancomunada", codigo: "CONJUNTA_MANCOMUNADA" },
  { id: 3, nombre: "Consorcio / Unión Temporal", codigo: "CONSORCIO_UT" },
];

function registro(valor: unknown, nombre: string): Registro {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    throw new Error(`No fue posible leer los datos de ${nombre}.`);
  }
  return valor as Registro;
}

function subregistro(datos: Registro, campo: string): Registro {
  return registro(datos[campo], campo);
}

function texto(datos: Registro, campo: string): string {
  const valor = datos[campo];
  if (typeof valor !== "string" || !valor.trim()) {
    throw new Error(`El campo ${campo} es obligatorio.`);
  }
  return valor.trim();
}

function textoOpcional(datos: Registro, campo: string): string {
  const valor = datos[campo];
  if (valor === undefined || valor === null || valor === "") {
    return "";
  }
  if (typeof valor !== "string") {
    throw new Error(`El campo ${campo} debe ser una cadena.`);
  }
  return valor.trim();
}

function entero(valor: unknown, campo: string, minimo = 1): number {
  const numero = typeof valor === "number"
    ? valor
    : typeof valor === "string" && /^\d+$/.test(valor.trim())
      ? Number(valor.trim())
      : Number.NaN;
  if (!Number.isSafeInteger(numero) || numero < minimo) {
    throw new Error(`El campo ${campo} debe ser un entero válido.`);
  }
  return numero;
}

function enteroOpcional(
  valor: unknown,
  campo: string,
  minimo = 1,
): number | undefined {
  if (valor === undefined || valor === null || valor === "") {
    return undefined;
  }
  return entero(valor, campo, minimo);
}

function numeroOpcional(
  valor: unknown,
  campo: string,
): number | undefined {
  if (
    valor === undefined
    || valor === null
    || (typeof valor === "string" && !valor.trim())
  ) {
    return undefined;
  }
  const numero = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(numero) || numero < 0) {
    throw new Error(`El campo ${campo} debe ser un número mayor o igual a 0.`);
  }
  return numero;
}

function booleanoOpcional(datos: Registro, campo: string): boolean | undefined {
  const valor = datos[campo];
  if (valor === undefined || valor === null || valor === "") {
    return undefined;
  }
  if (typeof valor !== "boolean") {
    throw new Error(`El campo ${campo} debe ser una respuesta Sí/No.`);
  }
  return valor;
}

function arregloRegistros(valor: unknown): Registro[] {
  if (!Array.isArray(valor)) {
    return [];
  }
  return valor.filter(
    (item): item is Registro =>
      typeof item === "object" && item !== null && !Array.isArray(item),
  );
}

function idDeMapa(datos: Registro | undefined): number | undefined {
  if (!datos) {
    return undefined;
  }
  const valor = datos["Id"];
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor > 0
    ? valor
    : undefined;
}

function nombreCompletoNatural(formulario: Registro): string {
  const identificacion = subregistro(formulario, "identificacion");
  return [
    textoOpcional(identificacion, "primerNombre"),
    textoOpcional(identificacion, "segundoNombre"),
    textoOpcional(identificacion, "primerApellido"),
    textoOpcional(identificacion, "segundoApellido"),
  ].filter(Boolean).join(" ").trim();
}

function opcionPorId(
  catalogo: OpcionCaracterizacion[],
  valor: unknown,
  campo: string,
): OpcionCaracterizacion {
  const id = entero(valor, campo);
  const opcion = catalogo.find((item) => item.id === id);
  if (!opcion) {
    throw new Error(`El catálogo no contiene la opción ${id} para ${campo}.`);
  }
  return opcion;
}

function opcionPorCodigo(
  catalogo: OpcionCaracterizacion[],
  codigo: string,
): OpcionCaracterizacion | undefined {
  const normalizado = codigo.trim().toUpperCase();
  return catalogo.find(
    (item) => (item.codigo ?? "").trim().toUpperCase() === normalizado,
  );
}

function idOpcionPorCodigo(
  catalogo: OpcionCaracterizacion[],
  codigo: string,
): number | undefined {
  return opcionPorCodigo(catalogo, codigo)?.id;
}

function infoCodigo(
  codigo: string,
  grupo: string,
  dato?: unknown,
): InfoComplementariaTerceroMidInput {
  const item: InfoComplementariaTerceroMidInput = {
    CodigoInfoComplementaria: codigo,
    CodigoGrupoInfoComplementaria: grupo,
  };
  if (dato !== undefined) {
    item.Dato = dato;
  }
  return item;
}

function infoOpcion(
  catalogo: OpcionCaracterizacion[],
  grupo: string,
  valor: unknown,
  campo: string,
): InfoComplementariaTerceroMidInput | undefined {
  if (valor === undefined || valor === null || valor === "") {
    return undefined;
  }
  const opcion = opcionPorId(catalogo, valor, campo);
  if (opcion.codigo) {
    return {
      CodigoInfoComplementaria: opcion.codigo,
      CodigoGrupoInfoComplementaria: grupo,
    };
  }
  return { InfoComplementariaId: opcion.id };
}

function infoOpcionConDato(
  catalogo: OpcionCaracterizacion[],
  grupo: string,
  valor: unknown,
  campo: string,
): InfoComplementariaTerceroMidInput | undefined {
  if (valor === undefined || valor === null || valor === "") {
    return undefined;
  }
  const opcion = opcionPorId(catalogo, valor, campo);
  if (!opcion.codigo) {
    throw new Error(`El catálogo no contiene el código de la opción para ${campo}.`);
  }
  return infoCodigo(opcion.codigo, grupo, opcion.id);
}

function infoBooleano(
  codigo: string,
  grupo: string,
  valor: boolean | undefined,
): InfoComplementariaTerceroMidInput | undefined {
  return valor === undefined ? undefined : infoCodigo(codigo, grupo, valor);
}

function infoEntero(
  codigo: string,
  grupo: string,
  valor: number | undefined,
): InfoComplementariaTerceroMidInput | undefined {
  return valor === undefined ? undefined : infoCodigo(codigo, grupo, valor);
}

function infoTexto(
  codigo: string,
  grupo: string,
  valor: string,
): InfoComplementariaTerceroMidInput | undefined {
  return valor ? infoCodigo(codigo, grupo, valor) : undefined;
}

function agregarInfo(
  destino: InfoComplementariaTerceroMidInput[],
  item: InfoComplementariaTerceroMidInput | undefined,
): void {
  if (item) {
    destino.push(item);
  }
}

function canalContacto(
  canales: OpcionCaracterizacion[],
  codigos: string[],
  campo: string,
): number {
  for (const codigo of codigos) {
    const encontrado = idOpcionPorCodigo(canales, codigo);
    if (encontrado !== undefined) {
      return encontrado;
    }
  }
  throw new Error(`No se encontró el canal de contacto ${campo}.`);
}

function contactosCombinados(
  deseados: ContactoProveedorMidInput[],
  existentes: ContactoMid[],
): ContactoProveedorMidInput[] {
  const salida: ContactoProveedorMidInput[] = [];
  const usados = new Set<number>();
  for (const deseado of deseados) {
    const existente = existentes.find(
      (item) =>
        item.TipoCanalContactoId === deseado.TipoCanalContactoId
        && (item.Proposito ?? "").toUpperCase() === deseado.Proposito.toUpperCase()
        && item.Id !== undefined,
    );
    salida.push(
      existente?.Id !== undefined
        ? { ...deseado, Id: existente.Id }
        : deseado,
    );
    if (existente?.Id !== undefined) {
      usados.add(existente.Id);
    }
  }
  for (const existente of existentes) {
    if (
      existente.Id === undefined
      || usados.has(existente.Id)
      || (existente.Proposito ?? "").toUpperCase() === "PAGOS"
    ) {
      continue;
    }
    salida.push({
      Id: existente.Id,
      TipoCanalContactoId: existente.TipoCanalContactoId ?? 0,
      Proposito: existente.Proposito ?? "",
      ValorEspecifico: existente.ValorEspecifico ?? "",
      Activo: false,
    });
  }
  return salida;
}

function contactosNaturales(
  formulario: Registro,
  catalogos: CatalogosCaracterizacionNatural,
  existentes: ContactoMid[],
): ContactoProveedorMidInput[] {
  const contacto = subregistro(formulario, "contacto");
  const nombre = nombreCompletoNatural(formulario).slice(0, 100);
  const email = textoOpcional(contacto, "correoElectronico");
  const telefono = textoOpcional(contacto, "telefonoCelular");
  const otro = textoOpcional(contacto, "otroContacto");
  const extension = textoOpcional(contacto, "extensionTelefonica");
  const emergenciaNombre = textoOpcional(contacto, "contactoEmergencia").slice(0, 100);
  const emergenciaTelefono = textoOpcional(contacto, "telefonoContactoEmergencia");
  for (const [campo, valor] of [
    ["correoElectronico", email],
    ["telefonoCelular", telefono],
    ["otroContacto", otro],
    ["telefonoContactoEmergencia", emergenciaTelefono],
  ] as const) {
    if (valor.length > 100) {
      throw new Error(`El campo ${campo} no puede superar 100 caracteres.`);
    }
  }
  const deseados: ContactoProveedorMidInput[] = [];
  if (email) {
    deseados.push({
      TipoCanalContactoId: canalContacto(
        catalogos.canalesContacto,
        CANALES_EMAIL,
        "EMAIL",
      ),
      Proposito: "NOTIFICACIONES",
      ValorEspecifico: email,
      ...(nombre ? { NombreContacto: nombre } : {}),
    });
  }
  if (telefono) {
    deseados.push({
      TipoCanalContactoId: canalContacto(
        catalogos.canalesContacto,
        CANALES_TEL_MOVIL,
        "TELÉFONO MÓVIL",
      ),
      Proposito: "CONTACTO",
      ValorEspecifico: telefono,
      ...(nombre ? { NombreContacto: nombre } : {}),
      ...(extension ? { Extension: extension } : {}),
    });
  }
  if (otro) {
    deseados.push({
      TipoCanalContactoId: canalContacto(
        catalogos.canalesContacto,
        CANALES_TEL_FIJO,
        "TELÉFONO FIJO",
      ),
      Proposito: "CONTACTO_ALTERNO",
      ValorEspecifico: otro,
      ...(nombre ? { NombreContacto: nombre } : {}),
    });
  }
  if (emergenciaTelefono) {
    deseados.push({
      TipoCanalContactoId: canalContacto(
        catalogos.canalesContacto,
        CANALES_TEL_MOVIL,
        "TELÉFONO MÓVIL",
      ),
      Proposito: "EMERGENCIA",
      ValorEspecifico: emergenciaTelefono,
      ...(emergenciaNombre ? { NombreContacto: emergenciaNombre } : {}),
    });
  }
  return contactosCombinados(deseados, existentes);
}

function contactosJuridicos(
  formulario: Registro,
  catalogos: CatalogosCaracterizacionJuridica,
  existentes: ContactoMid[],
): ContactoProveedorMidInput[] {
  const correo = textoOpcional(formulario, "correoNotificaciones");
  const telefono = textoOpcional(formulario, "telefonoAlterno");
  const asesor = textoOpcional(formulario, "telefonoAsesor");
  const nombreAsesor = textoOpcional(formulario, "contactoComercial").slice(0, 100);
  const extension = textoOpcional(formulario, "extension");
  const razonSocial = textoOpcional(formulario, "razonSocial").slice(0, 100);
  for (const [campo, valor] of [
    ["correoNotificaciones", correo],
    ["telefonoAlterno", telefono],
    ["telefonoAsesor", asesor],
  ] as const) {
    if (valor.length > 100) {
      throw new Error(`El campo ${campo} no puede superar 100 caracteres.`);
    }
  }
  const deseados: ContactoProveedorMidInput[] = [];
  if (correo) {
    deseados.push({
      TipoCanalContactoId: canalContacto(
        catalogos.canalesContacto,
        CANALES_EMAIL,
        "EMAIL",
      ),
      Proposito: "NOTIFICACIONES",
      ValorEspecifico: correo,
      ...(razonSocial ? { NombreContacto: razonSocial } : {}),
    });
  }
  if (telefono) {
    deseados.push({
      TipoCanalContactoId: canalContacto(
        catalogos.canalesContacto,
        CANALES_TEL_FIJO,
        "TELÉFONO FIJO",
      ),
      Proposito: "COMERCIAL",
      ValorEspecifico: telefono,
      ...(extension ? { Extension: extension } : {}),
    });
  }
  if (asesor) {
    deseados.push({
      TipoCanalContactoId: canalContacto(
        catalogos.canalesContacto,
        CANALES_TEL_MOVIL,
        "TELÉFONO MÓVIL",
      ),
      Proposito: "ASESOR",
      ValorEspecifico: asesor,
      ...(nombreAsesor ? { NombreContacto: nombreAsesor } : {}),
    });
  }
  return contactosCombinados(deseados, existentes);
}

function direccionNatural(
  formulario: Registro,
  catalogos: CatalogosCaracterizacionNatural,
): Record<string, unknown> {
  const residencia = subregistro(formulario, "residencia");
  const paisId = enteroOpcional(
    residencia["paisResidencia"],
    "residencia.paisResidencia",
  );
  const pais = paisId !== undefined
    ? opcionPorId(catalogos.paises, paisId, "residencia.paisResidencia")
    : undefined;
  const esExterior = !!pais
    && pais.nombre
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase() !== "colombia";

  if (esExterior) {
    const departamentoId = enteroOpcional(
      residencia["departamentoResidencia"],
      "residencia.departamentoResidencia",
    );
    const ciudadId = enteroOpcional(
      residencia["ciudadMunicipioResidencia"],
      "residencia.ciudadMunicipioResidencia",
    );
    const direccion = texto(residencia, "direccionExterior");
    return {
      PaisId: paisId,
      EsExterior: true,
      ...(departamentoId !== undefined ? { DepartamentoId: departamentoId } : {}),
      ...(ciudadId !== undefined ? { CiudadId: ciudadId } : {}),
      Direccion: direccion,
    };
  }

  const viaId = entero(residencia["via"], "residencia.via");
  const via = opcionPorId(catalogos.tiposVia, viaId, "residencia.via");
  const interiorId = enteroOpcional(
    residencia["interior1"],
    "residencia.interior1",
  );
  const interior = interiorId !== undefined
    ? opcionPorId(catalogos.tiposInterior, interiorId, "residencia.interior1")
    : undefined;
  const detalleVia = texto(residencia, "detalleVia");
  const numeroCruce = texto(residencia, "numeroCruce");
  const placaPuerta = texto(residencia, "placaPuerta");
  const detalleInterior = textoOpcional(residencia, "detalleInterior");
  const direccion = [
    via.nombre.trim(),
    detalleVia,
    `# ${numeroCruce}`,
    `- ${placaPuerta}`,
    interior ? `Int. ${interior.nombre.trim()} ${detalleInterior}`.trim() : "",
  ].filter(Boolean).join(" ").trim();
  return {
    ...(paisId !== undefined ? { PaisId: paisId } : {}),
    EsExterior: false,
    DepartamentoId: entero(
      residencia["departamentoResidencia"],
      "residencia.departamentoResidencia",
    ),
    CiudadId: entero(
      residencia["ciudadMunicipioResidencia"],
      "residencia.ciudadMunicipioResidencia",
    ),
    ViaId: viaId,
    Via: via.nombre.trim(),
    DetalleVia: detalleVia,
    NumeroCruce: numeroCruce,
    PlacaPuerta: placaPuerta,
    ...(interiorId !== undefined ? { InteriorId: interiorId } : {}),
    Interior: interior?.nombre.trim() ?? "",
    DetalleInterior: detalleInterior,
    Direccion: direccion,
  };
}

function direccionJuridica(
  formulario: Registro,
  catalogos: CatalogosCaracterizacionJuridica,
): Record<string, unknown> {
  const paisId = enteroOpcional(
    formulario["paisDomicilio"],
    "paisDomicilio",
  );
  const pais = paisId !== undefined
    ? opcionPorId(catalogos.paises, paisId, "paisDomicilio")
    : undefined;
  const esExterior = !!pais
    && pais.nombre
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase() !== "colombia";

  if (esExterior) {
    const departamentoId = enteroOpcional(
      formulario["departamento"],
      "departamento",
    );
    const ciudadId = enteroOpcional(formulario["ciudad"], "ciudad");
    return {
      PaisId: paisId,
      EsExterior: true,
      ...(departamentoId !== undefined ? { DepartamentoId: departamentoId } : {}),
      ...(ciudadId !== undefined ? { CiudadId: ciudadId } : {}),
      Direccion: texto(formulario, "direccionExterior"),
    };
  }

  const viaId = entero(formulario["tipoVia"], "tipoVia");
  const via = opcionPorId(catalogos.tipoVia, viaId, "tipoVia");
  const interiorId = enteroOpcional(formulario["interiorTipo"], "interiorTipo");
  const interior = interiorId !== undefined
    ? opcionPorId(catalogos.tipoInterior, interiorId, "interiorTipo")
    : undefined;
  const detalleVia = texto(formulario, "detalleVia");
  const numeroCruce = texto(formulario, "numeroCruce");
  const placaPuerta = texto(formulario, "placaPuerta");
  const detalleInterior = textoOpcional(formulario, "detalleInterior");
  const direccion = [
    via.nombre.trim(),
    detalleVia,
    `# ${numeroCruce}`,
    `- ${placaPuerta}`,
    interior ? `Int. ${interior.nombre.trim()} ${detalleInterior}`.trim() : "",
  ].filter(Boolean).join(" ").trim();
  return {
    ...(paisId !== undefined ? { PaisId: paisId } : {}),
    EsExterior: false,
    DepartamentoId: entero(formulario["departamento"], "departamento"),
    CiudadId: entero(formulario["ciudad"], "ciudad"),
    ViaId: viaId,
    Via: via.nombre.trim(),
    DetalleVia: detalleVia,
    NumeroCruce: numeroCruce,
    PlacaPuerta: placaPuerta,
    ...(interiorId !== undefined ? { InteriorId: interiorId } : {}),
    Interior: interior?.nombre.trim() ?? "",
    DetalleInterior: detalleInterior,
    Direccion: direccion,
  };
}

function perfilNatural(
  formulario: Registro,
  datosConsultados: ProveedorMidMaterializado | undefined,
): PerfilProveedorMidInput[] {
  const identificacion = subregistro(formulario, "identificacion");
  const perfilId = enteroOpcional(
    identificacion["perfilRolPrincipal"],
    "identificacion.perfilRolPrincipal",
  );
  if (perfilId === undefined) {
    return [];
  }
  const existentes = arregloRegistros(datosConsultados?.["PerfilProveedor"]);
  const actual = existentes.find(
    (item) => Number(item["PerfilId"]) === perfilId,
  );
  const salida: PerfilProveedorMidInput[] = [
    actual && idDeMapa(actual) !== undefined
      ? { Id: idDeMapa(actual), PerfilId: perfilId }
      : { PerfilId: perfilId },
  ];
  for (const existente of existentes) {
    const id = idDeMapa(existente);
    if (id !== undefined && Number(existente["PerfilId"]) !== perfilId) {
      salida.push({ Id: id, Activo: false });
    }
  }
  return salida;
}

function actividadesCombinadas(
  idsFormulario: unknown,
  datosConsultados: ProveedorMidMaterializado | undefined,
): ActividadEconomicaProveedorMidInput[] {
  if (idsFormulario === undefined || idsFormulario === null) {
    return [];
  }
  if (!Array.isArray(idsFormulario)) {
    throw new Error("Las actividades económicas deben ser una lista de IDs.");
  }
  const deseados = new Set<number>();
  for (const [indice, valor] of idsFormulario.entries()) {
    deseados.add(entero(valor, `actividadesCiiu[${indice}]`));
  }
  const existentes = arregloRegistros(
    datosConsultados?.["ActividadEconomicaProveedor"],
  );
  const salida: ActividadEconomicaProveedorMidInput[] = [];
  const usados = new Set<number>();
  for (const id of deseados) {
    const existente = existentes.find(
      (item) => Number(item["ActividadEconomicaId"]) === id,
    );
    const existenteId = idDeMapa(existente);
    salida.push(
      existenteId !== undefined
        ? { Id: existenteId, ActividadEconomicaId: id }
        : { ActividadEconomicaId: id },
    );
    if (existenteId !== undefined) {
      usados.add(existenteId);
    }
  }
  for (const existente of existentes) {
    const id = idDeMapa(existente);
    if (id === undefined || usados.has(id)) {
      continue;
    }
    const actividadId = Number(existente["ActividadEconomicaId"]);
    if (Number.isSafeInteger(actividadId) && actividadId > 0) {
      salida.push({
        Id: id,
        ActividadEconomicaId: actividadId,
        Activo: false,
      });
    }
  }
  return salida;
}

function proveedorNaturalNatural(
  formulario: Registro,
  seccion: SeccionCaracterizacionNatural,
): ProveedorNaturalMidInput | undefined {
  const identificacion = subregistro(formulario, "identificacion");
  const caracterizacion = subregistro(formulario, "caracterizacion");
  const experiencia = subregistro(formulario, "experiencia");
  const tributario = subregistro(formulario, "tributario");
  const afiliaciones = subregistro(formulario, "afiliacionesFinanzas");
  const datos: ProveedorNaturalMidInput = {};
  if (seccion === "paso1") {
    const paisNacimiento = enteroOpcional(
      identificacion["paisNacimiento"],
      "identificacion.paisNacimiento",
    );
    if (paisNacimiento !== undefined) {
      datos.PaisNacimientoId = paisNacimiento;
    }
    const experienciaLaboral = enteroOpcional(
      experiencia["experienciaLaboralTotal"],
      "experiencia.experienciaLaboralTotal",
      0,
    );
    if (experienciaLaboral !== undefined) {
      datos.ExperienciaLaboral = experienciaLaboral;
    }
    const experienciaProfesional = enteroOpcional(
      experiencia["experienciaProfesional"],
      "experiencia.experienciaProfesional",
      0,
    );
    if (experienciaProfesional !== undefined) {
      datos.ExperienciaProfesional = experienciaProfesional;
    }
    const medicina = booleanoOpcional(tributario, "medicinaPrepagada");
    if (medicina !== undefined) {
      datos.MedicinaPrepagada = medicina;
    }
    const responsableIva = booleanoOpcional(tributario, "responsableIva");
    if (responsableIva !== undefined) {
      datos.ResponsableIva = responsableIva;
    }
    const reside = booleanoOpcional(tributario, "resideFiscalmenteColombia");
    if (reside !== undefined) {
      datos.ResideColombia = reside;
    }
    const pensionVoluntaria = booleanoOpcional(
      tributario,
      "aportesPensionVoluntaria",
    );
    if (pensionVoluntaria !== undefined) {
      datos.PensionVoluntaria = pensionVoluntaria;
    }
    const valorUvt = numeroOpcional(
      tributario["valorUvtPrepagada"],
      "tributario.valorUvtPrepagada",
    );
    if (valorUvt !== undefined) {
      datos.ValorUvtPrepagada = valorUvt;
    }
    const interesAfc = numeroOpcional(
      tributario["interesViviendaAfc"],
      "tributario.interesViviendaAfc",
    );
    if (interesAfc !== undefined) {
      datos.InteresViviendaAfc = interesAfc;
    }
    const valorAfc = numeroOpcional(
      tributario["valorAfc"],
      "tributario.valorAfc",
    );
    if (valorAfc !== undefined) {
      datos.ValorAfc = valorAfc;
    }
    const valorPension = numeroOpcional(
      tributario["valorPensionVoluntaria"],
      "tributario.valorPensionVoluntaria",
    );
    if (valorPension !== undefined) {
      datos.ValorPensionVoluntaria = valorPension;
    }
    for (const [campoFormulario, campoMid] of [
      ["dependienteHijoMejorEdad", "DependienteHijoMejorEdad"],
      ["dependienteHijoMenos23Estudiando", "DependienteHijoMenos23Estudiando"],
      ["dependienteHijoMas23Discapacitado", "DependienteHijoMas23Discapacitado"],
      ["dependienteConyuge", "DependienteConyuge"],
      ["dependientePadreOHermano", "DependientePadreOHermano"],
    ] as const) {
      const valor = booleanoOpcional(caracterizacion, campoFormulario);
      if (valor !== undefined) {
        (datos as Record<string, unknown>)[campoMid] = valor;
      }
    }
  }
  if (seccion === "paso2") {
    const pensionado = booleanoOpcional(
      afiliaciones,
      "pensionadoAsignacionRetiro",
    );
    if (pensionado !== undefined) {
      datos.Pensionado = pensionado;
    }
  }
  return Object.keys(datos).length > 0 ? datos : undefined;
}

function infoNaturalPaso1(
  formulario: Registro,
  catalogos: CatalogosCaracterizacionNatural,
): InfoComplementariaTerceroMidInput[] {
  const identificacion = subregistro(formulario, "identificacion");
  const caracterizacion = subregistro(formulario, "caracterizacion");
  const tributario = subregistro(formulario, "tributario");
  const contacto = subregistro(formulario, "contacto");
  const residencia = subregistro(formulario, "residencia");
  const info: InfoComplementariaTerceroMidInput[] = [];
  agregarInfo(info, infoOpcionConDato(catalogos.rangoEdad ?? [], "RANGO_EDAD", identificacion["rangoEdad"], "identificacion.rangoEdad"));
  agregarInfo(info, infoOpcion(catalogos.genero, "Grupo_6", identificacion["genero"], "identificacion.genero"));
  agregarInfo(info, infoOpcion(catalogos.estadoCivil, "Grupo_2", caracterizacion["estadoCivil"], "caracterizacion.estadoCivil"));
  agregarInfo(info, infoOpcion(catalogos.grupoEtnico, "Grupo_3", caracterizacion["grupoEtnico"], "caracterizacion.grupoEtnico"));
  agregarInfo(info, infoOpcion(catalogos.seReconoceComo, "IDENTIDAD_GENERO", caracterizacion["seReconoceComo"], "caracterizacion.seReconoceComo"));
  agregarInfo(info, infoOpcion(catalogos.orientacionSexual, "ORIENTACION_SEXUAL", caracterizacion["orientacionSexual"], "caracterizacion.orientacionSexual"));
  agregarInfo(info, infoOpcion(catalogos.discapacidad, "Grupo_1", caracterizacion["discapacidad"], "caracterizacion.discapacidad"));
  agregarInfo(info, infoBooleano("MIGRANTE", "Grupo_9", booleanoOpcional(caracterizacion, "esMigrante")));
  agregarInfo(info, infoBooleano("REINCORPORADO", "Grupo_9", booleanoOpcional(caracterizacion, "esReincorporado")));
  agregarInfo(info, infoBooleano("PRIMERA_VINCULACIÓN", "Grupo_9", booleanoOpcional(caracterizacion, "esPrimeraVinculacion")));
  agregarInfo(info, infoBooleano("VICTIMA_CONFLICTO", "Grupo_9", booleanoOpcional(caracterizacion, "victimaConflictoArmado")));
  agregarInfo(info, infoBooleano("HIJOS", "Grupo_9", booleanoOpcional(caracterizacion, "tieneHijos")));
  const numeroHijos = enteroOpcional(
    caracterizacion["numeroHijos"],
    "caracterizacion.numeroHijos",
    0,
  );
  agregarInfo(info, infoEntero("NUMERO_HIJOS", "Grupo_9", numeroHijos));
  agregarInfo(info, infoBooleano("CABEZA_FAMILIA", "Grupo_9", booleanoOpcional(caracterizacion, "esCabezaFamilia")));
  agregarInfo(info, infoBooleano("PERSONA_PEP", "Grupo_9", booleanoOpcional(caracterizacion, "esPep")));
  agregarInfo(info, infoBooleano("PERSONAS_A_CARGO", "Grupo_9", booleanoOpcional(caracterizacion, "personasACargo")));
  agregarInfo(info, infoBooleano("DECLARANTE_RENTA", "Grupo_9", booleanoOpcional(tributario, "declaranteRenta")));
  agregarInfo(info, infoBooleano("CUENTA_AFC", "Grupo_9", booleanoOpcional(tributario, "cuentaAfc")));
  agregarInfo(info, infoTexto("SITIO_WEB", "PROVEEDOR_NATURAL", textoOpcional(contacto, "sitioWebPortafolio")));
  agregarInfo(info, infoEntero(
    "PAIS_EXPEDICION",
    "PROVEEDOR_NATURAL",
    enteroOpcional(identificacion["paisExpedicion"], "identificacion.paisExpedicion"),
  ));
  agregarInfo(info, infoEntero(
    "DEPTO_EXPEDICION",
    "PROVEEDOR_NATURAL",
    enteroOpcional(identificacion["departamentoExpedicion"], "identificacion.departamentoExpedicion"),
  ));
  agregarInfo(info, infoEntero(
    "LUGAR_RESIDENCIA",
    "Grupo_10",
    enteroOpcional(residencia["ciudadMunicipioResidencia"], "residencia.ciudadMunicipioResidencia"),
  ));
  agregarInfo(info, infoCodigo("DIRECCIÓN", "Grupo_10", direccionNatural(formulario, catalogos)));
  return info;
}

function infoNaturalPaso2(
  formulario: Registro,
): InfoComplementariaTerceroMidInput[] {
  const afiliaciones = subregistro(formulario, "afiliacionesFinanzas");
  const info: InfoComplementariaTerceroMidInput[] = [];
  agregarInfo(info, infoEntero(
    "EPS",
    "V",
    enteroOpcional(afiliaciones["eps"], "afiliacionesFinanzas.eps"),
  ));
  agregarInfo(info, infoEntero(
    "AFP",
    "PROVEEDOR_NATURAL",
    enteroOpcional(afiliaciones["afp"], "afiliacionesFinanzas.afp"),
  ));
  agregarInfo(info, infoEntero(
    "CCF",
    "PROVEEDOR_NATURAL",
    enteroOpcional(afiliaciones["ccf"], "afiliacionesFinanzas.ccf"),
  ));
  return info;
}

function infoNaturalPaso4(
  formulario: Registro,
): InfoComplementariaTerceroMidInput[] {
  const actividad = subregistro(formulario, "actividadDeclaracion");
  const documentos = subregistro(formulario, "documentos");
  const info: InfoComplementariaTerceroMidInput[] = [];
  agregarInfo(info, infoEntero(
    "ACTIVIDAD_PRINCIPAL",
    "PROVEEDOR_NATURAL",
    enteroOpcional(actividad["actividadCiiuPrincipalId"], "actividadDeclaracion.actividadCiiuPrincipalId"),
  ));
  const aplicaRup = textoOpcional(documentos, "aplicaRup");
  if (aplicaRup) {
    agregarInfo(info, infoCodigo(
      "APLICA_RUP",
      "PROVEEDOR_NATURAL",
      aplicaRup.toLowerCase() === "si",
    ));
  }
  return info;
}

export function mapearCaracterizacionNaturalMid(
  valorFormulario: unknown,
  catalogos: CatalogosCaracterizacionNatural,
  seccion: SeccionCaracterizacionNatural,
  terceroId: number,
  datosConsultados?: ProveedorMidMaterializado,
): RegistroCaracterizacionNaturalMid {
  const formulario = registro(valorFormulario, "persona natural");
  const contacto = subregistro(formulario, "contacto");
  const actividad = subregistro(formulario, "actividadDeclaracion");
  const existentesContacto = arregloRegistros(datosConsultados?.["Contacto"]).map(
    (item): ContactoMid => ({
      ...(idDeMapa(item) !== undefined ? { Id: idDeMapa(item) } : {}),
      TipoCanalContactoId: Number(item["TipoCanalContactoId"]),
      Proposito: typeof item["Proposito"] === "string" ? item["Proposito"] : "",
      ValorEspecifico: typeof item["ValorEspecifico"] === "string" ? item["ValorEspecifico"] : "",
      NombreContacto: typeof item["NombreContacto"] === "string" ? item["NombreContacto"] : undefined,
      Extension: typeof item["Extension"] === "string" ? item["Extension"] : undefined,
    }),
  );
  const payload: RegistroCaracterizacionNaturalMid = {
    TerceroId: entero(terceroId, "TerceroId"),
  };
  if (seccion === "paso1") {
    payload.InfoComplementariaTercero = infoNaturalPaso1(formulario, catalogos);
    const proveedorNatural = proveedorNaturalNatural(formulario, "paso1");
    if (proveedorNatural) {
      payload.ProveedorNatural = proveedorNatural;
    }
    const perfiles = perfilNatural(formulario, datosConsultados);
    if (perfiles.length > 0) {
      payload.PerfilProveedor = perfiles;
    }
    const contactos = contactosNaturales(formulario, catalogos, existentesContacto);
    if (contactos.length > 0) {
      payload.Contacto = contactos;
    }
  }
  if (seccion === "paso2") {
    payload.InfoComplementariaTercero = infoNaturalPaso2(formulario);
    const proveedorNatural = proveedorNaturalNatural(formulario, "paso2");
    if (proveedorNatural) {
      payload.ProveedorNatural = proveedorNatural;
    }
  }
  if (seccion === "paso4") {
    payload.InfoComplementariaTercero = infoNaturalPaso4(formulario);
    const actividades = actividadesCombinadas(
      actividad["actividadesCiiu"],
      datosConsultados,
    );
    if (actividades.length > 0) {
      payload.ActividadEconomicaProveedor = actividades;
    }
    const portafolio = textoOpcional(actividad, "portafolioCapacidadEntrega");
    if (portafolio) {
      payload.DescripcionPortafolio = portafolio;
    }
    const consentimiento = booleanoOpcional(actividad, "consentimientoExpreso");
    if (consentimiento !== undefined) {
      payload.Consentimiento = consentimiento;
    }
  }
  return payload;
}

function representanteJuridico(
  formulario: Registro,
  catalogos: CatalogosCaracterizacionJuridica,
): RepresentanteMidInput | undefined {
  const tipoDocumentoId = enteroOpcional(
    formulario["tipoDocumentoRepresentante"],
    "tipoDocumentoRepresentante",
  );
  const numero = textoOpcional(formulario, "documentoRepresentante");
  const cargoId = enteroOpcional(
    formulario["cargoRepresentante"],
    "cargoRepresentante",
  );
  if (tipoDocumentoId === undefined || !numero || cargoId === undefined) {
    return undefined;
  }
  const tipoDocumento = opcionPorId(
    catalogos.tipoDocumento,
    tipoDocumentoId,
    "tipoDocumentoRepresentante",
  );
  const cargo = opcionPorId(catalogos.cargo, cargoId, "cargoRepresentante");
  return {
    ...(tipoDocumento.codigo ? { CodigoTipoDocumento: tipoDocumento.codigo } : {}),
    TipoDocumentoId: tipoDocumento.id,
    Numero: numero,
    ...(cargo.codigo ? { CodigoCargo: cargo.codigo } : {}),
    CargoId: cargo.id,
    ...(textoOpcional(formulario, "primerNombre")
      ? { PrimerNombre: textoOpcional(formulario, "primerNombre") }
      : {}),
    ...(textoOpcional(formulario, "segundoNombre")
      ? { SegundoNombre: textoOpcional(formulario, "segundoNombre") }
      : {}),
    ...(textoOpcional(formulario, "primerApellido")
      ? { PrimerApellido: textoOpcional(formulario, "primerApellido") }
      : {}),
    ...(textoOpcional(formulario, "segundoApellido")
      ? { SegundoApellido: textoOpcional(formulario, "segundoApellido") }
      : {}),
  };
}

function infoJuridicaPaso1(
  formulario: Registro,
  catalogos: CatalogosCaracterizacionJuridica,
): InfoComplementariaTerceroMidInput[] {
  const info: InfoComplementariaTerceroMidInput[] = [];
  const calidad = textoOpcional(formulario, "calidadGranContribuyente");
  if (calidad) {
    agregarInfo(info, infoCodigo("CALIDAD_GRAN_CONTRIB", "PROVEEDOR_JURIDICO", calidad));
  }
  agregarInfo(info, infoTexto("SITIO_WEB", "PROVEEDOR_JURIDICO", textoOpcional(formulario, "sitioWeb")));
  agregarInfo(info, infoCodigo("DIRECCIÓN", "Grupo_10", direccionJuridica(formulario, catalogos)));
  return info;
}

function infoJuridicaPaso4(
  formulario: Registro,
): InfoComplementariaTerceroMidInput[] {
  const info: InfoComplementariaTerceroMidInput[] = [];
  agregarInfo(info, infoEntero(
    "ACTIVIDAD_PRINCIPAL",
    "PROVEEDOR_JURIDICO",
    enteroOpcional(formulario["actividadCiiuPrincipalId"], "actividadCiiuPrincipalId"),
  ));
  const tieneRup = formulario["tieneRup"];
  if (typeof tieneRup === "boolean") {
    agregarInfo(info, infoBooleano("APLICA_RUP", "PROVEEDOR_JURIDICO", tieneRup));
  }
  return info;
}

function proveedorJuridico(
  formulario: Registro,
  catalogos: CatalogosCaracterizacionJuridica,
): ProveedorJuridicoMidInput {
  const datos: ProveedorJuridicoMidInput = {};
  const procedenciaId = enteroOpcional(formulario["procedencia"], "procedencia");
  if (procedenciaId !== undefined) {
    const opcion = opcionPorId(catalogos.procedencia, procedenciaId, "procedencia");
    datos.ProcedenciaEmpresaId = opcion.id;
    if (opcion.codigo) {
      datos.CodigoProcedencia = opcion.codigo;
    }
  }
  const tipoConformacionId = enteroOpcional(
    formulario["tipoConformacionLegal"],
    "tipoConformacionLegal",
  );
  if (tipoConformacionId === undefined) {
    throw new Error("Seleccione el tipo de conformación legal de la empresa.");
  }
  const tipoConformacion = opcionPorId(
    catalogos.tipoConformacionLegal,
    tipoConformacionId,
    "tipoConformacionLegal",
  );
  datos.TipoConformacionId = tipoConformacion.id;
  if (tipoConformacion.codigo) {
    datos.CodigoTipoConformacion = tipoConformacion.codigo;
  }
  const regimenId = enteroOpcional(
    formulario["regimenContributivo"],
    "regimenContributivo",
  );
  if (regimenId !== undefined) {
    const opcion = opcionPorId(
      catalogos.regimenContributivo,
      regimenId,
      "regimenContributivo",
    );
    datos.RegimenContributivo = opcion.id;
    if (opcion.codigo) {
      datos.CodigoRegimenContributivo = opcion.codigo;
    }
  }
  const mapa: Array<[string, keyof ProveedorJuridicoMidInput]> = [
    ["exclusividadImportacion", "ExclusividadProducto"],
    ["clasificacionPyme", "Pyme"],
    ["registroMercantilActivo", "RegistroMercantil"],
    ["sujetoRetencion", "SujetoRetencion"],
    ["agenteRetenedor", "AgenteRetenedor"],
    ["responsableIca", "ResponsableIca"],
    ["responsableIva", "ResponsableIva"],
  ];
  for (const [campoFormulario, campoMid] of mapa) {
    const valor = booleanoOpcional(formulario, campoFormulario);
    if (valor !== undefined) {
      (datos as Record<string, unknown>)[campoMid] = valor;
    }
  }
  const ciudad = enteroOpcional(formulario["ciudad"], "ciudad");
  const ciudadOrigen = enteroOpcional(
    formulario["ciudadOrigen"],
    "ciudadOrigen",
  );
  const PaisOrigenId = enteroOpcional(formulario["paisOrigen"], "paisOrigen");
  if (PaisOrigenId !== undefined) {
    datos.PaisOrigenId = PaisOrigenId;
  }
  const paisOrigen = PaisOrigenId !== undefined
    ? opcionPorId(catalogos.paises, PaisOrigenId, "paisOrigen")
    : undefined;
  const origenColombia = !!paisOrigen
    && paisOrigen.nombre
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase() === "colombia";
  const ciudadOrigenFinal = origenColombia
    ? (ciudadOrigen ?? ciudad)
    : ciudadOrigen;
  if (ciudadOrigenFinal !== undefined) {
    datos.CiudadOrigenId = ciudadOrigenFinal;
  } else if (!origenColombia) {
    datos.CiudadOrigenId = 0;
  }
  const codigoPostal = textoOpcional(formulario, "codigoPostal");
  if (codigoPostal) {
    datos.CodigoPostal = codigoPostal;
  }
  return datos;
}

export function mapearCaracterizacionJuridicaMid(
  valorFormulario: unknown,
  catalogos: CatalogosCaracterizacionJuridica,
  seccion: SeccionCaracterizacionJuridica,
  terceroId: number,
  datosConsultados?: ProveedorMidMaterializado,
  representante?: RepresentanteMidInput,
): RegistroCaracterizacionJuridicaMid {
  const formulario = registro(valorFormulario, "persona jurídica");
  const existentesContacto = arregloRegistros(datosConsultados?.["Contacto"]).map(
    (item): ContactoMid => ({
      ...(idDeMapa(item) !== undefined ? { Id: idDeMapa(item) } : {}),
      TipoCanalContactoId: Number(item["TipoCanalContactoId"]),
      Proposito: typeof item["Proposito"] === "string" ? item["Proposito"] : "",
      ValorEspecifico: typeof item["ValorEspecifico"] === "string" ? item["ValorEspecifico"] : "",
      NombreContacto: typeof item["NombreContacto"] === "string" ? item["NombreContacto"] : undefined,
      Extension: typeof item["Extension"] === "string" ? item["Extension"] : undefined,
    }),
  );
  const payload: RegistroCaracterizacionJuridicaMid = {
    TerceroId: entero(terceroId, "TerceroId"),
  };
  if (seccion === "paso1") {
    const rep = representante ?? representanteJuridico(formulario, catalogos);
    if (rep) {
      payload.Representante = rep;
    }
    payload.InfoComplementariaTercero = infoJuridicaPaso1(formulario, catalogos);
    payload.ProveedorJuridico = proveedorJuridico(formulario, catalogos);
    const contactos = contactosJuridicos(formulario, catalogos, existentesContacto);
    if (contactos.length > 0) {
      payload.Contacto = contactos;
    }
  }
  if (seccion === "paso4") {
    payload.InfoComplementariaTercero = infoJuridicaPaso4(formulario);
    const actividades = actividadesCombinadas(
      formulario["actividadesCiiu"],
      datosConsultados,
    );
    if (actividades.length > 0) {
      payload.ActividadEconomicaProveedor = actividades;
    }
    const portafolio = textoOpcional(formulario, "descripcionServicios");
    if (portafolio) {
      payload.DescripcionPortafolio = portafolio;
    }
    const consentimiento = booleanoOpcional(formulario, "aceptaTratamiento");
    if (consentimiento !== undefined) {
      payload.Consentimiento = consentimiento;
    }
  }
  return payload;
}

// ---------------------------------------------------------------------------
// Consulta -> formulario
// ---------------------------------------------------------------------------

interface InfoRespuesta {
  CodigoInfoComplementaria?: string;
  CodigoGrupoInfoComplementaria?: string;
  Dato?: unknown;
}

function infoRespuesta(datos: ProveedorMidMaterializado): InfoRespuesta[] {
  return arregloRegistros(datos["InfoComplementariaTercero"]).map(
    (item): InfoRespuesta => ({
      CodigoInfoComplementaria: typeof item["CodigoInfoComplementaria"] === "string"
        ? item["CodigoInfoComplementaria"]
        : undefined,
      CodigoGrupoInfoComplementaria: typeof item["CodigoGrupoInfoComplementaria"] === "string"
        ? item["CodigoGrupoInfoComplementaria"]
        : undefined,
      Dato: item["Dato"],
    }),
  );
}

function infoPorCodigo(
  datos: ProveedorMidMaterializado,
  codigo: string,
): InfoRespuesta | undefined {
  const normalizado = codigo.trim().toUpperCase();
  return infoRespuesta(datos).find(
    (item) => (item.CodigoInfoComplementaria ?? "").trim().toUpperCase() === normalizado,
  );
}

function infoOpcionPorGrupo(
  datos: ProveedorMidMaterializado,
  grupo: string,
): string | undefined {
  const normalizado = grupo.trim().toUpperCase();
  return infoRespuesta(datos).find(
    (item) => (item.CodigoGrupoInfoComplementaria ?? "").trim().toUpperCase() === normalizado,
  )?.CodigoInfoComplementaria;
}

function booleanoInfo(
  datos: ProveedorMidMaterializado,
  codigo: string,
): boolean | undefined {
  const valor = infoPorCodigo(datos, codigo)?.Dato;
  return typeof valor === "boolean" ? valor : undefined;
}

function enteroInfo(
  datos: ProveedorMidMaterializado,
  codigo: string,
): number | undefined {
  const valor = infoPorCodigo(datos, codigo)?.Dato;
  if (typeof valor === "number" && Number.isSafeInteger(valor) && valor > 0) {
    return valor;
  }
  if (typeof valor === "string" && /^\d+$/.test(valor.trim())) {
    return Number(valor.trim());
  }
  return undefined;
}

function textoInfo(
  datos: ProveedorMidMaterializado,
  codigo: string,
): string | undefined {
  const valor = infoPorCodigo(datos, codigo)?.Dato;
  return typeof valor === "string" && valor.trim() ? valor.trim() : undefined;
}

function objetoInfo(
  datos: ProveedorMidMaterializado,
  codigo: string,
): Registro | undefined {
  const valor = infoPorCodigo(datos, codigo)?.Dato;
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? valor as Registro
    : undefined;
}

function contactosRespuesta(datos: ProveedorMidMaterializado): ContactoMid[] {
  return arregloRegistros(datos["Contacto"]).map(
    (item): ContactoMid => ({
      ...(idDeMapa(item) !== undefined ? { Id: idDeMapa(item) } : {}),
      TipoCanalContactoId: Number(item["TipoCanalContactoId"]),
      Proposito: typeof item["Proposito"] === "string" ? item["Proposito"] : "",
      ValorEspecifico: typeof item["ValorEspecifico"] === "string" ? item["ValorEspecifico"] : "",
      NombreContacto: typeof item["NombreContacto"] === "string" ? item["NombreContacto"] : undefined,
      Extension: typeof item["Extension"] === "string" ? item["Extension"] : undefined,
    }),
  );
}

function contactoPorProposito(
  datos: ProveedorMidMaterializado,
  proposito: string,
): ContactoMid | undefined {
  const normalizado = proposito.trim().toUpperCase();
  return contactosRespuesta(datos).find(
    (item) => (item.Proposito ?? "").trim().toUpperCase() === normalizado,
  );
}

function direccionRespuesta(datos: ProveedorMidMaterializado): Registro | undefined {
  const direccion = objetoInfo(datos, "DIRECCIÓN");
  return direccion;
}

function aplicarDireccion(
  destino: Registro,
  direccion: Registro | undefined,
): void {
  if (!direccion) {
    return;
  }
  const departamento = Number(direccion["DepartamentoId"]);
  const ciudad = Number(direccion["CiudadId"]);
  const via = Number(direccion["ViaId"]);
  const interior = Number(direccion["InteriorId"]);
  const pais = Number(direccion["PaisId"]);
  if (Number.isSafeInteger(pais) && pais > 0) {
    destino["paisResidencia"] = pais;
    destino["paisDomicilio"] = pais;
  }
  if (direccion["EsExterior"] === true && typeof direccion["Direccion"] === "string") {
    destino["direccionExterior"] = direccion["Direccion"];
  }
  if (Number.isSafeInteger(departamento) && departamento > 0) {
    destino["departamentoResidencia"] = departamento;
    destino["departamento"] = departamento;
  }
  if (Number.isSafeInteger(ciudad) && ciudad > 0) {
    destino["ciudadMunicipioResidencia"] = ciudad;
    destino["ciudad"] = ciudad;
  }
  if (Number.isSafeInteger(via) && via > 0) {
    destino["via"] = via;
    destino["tipoVia"] = via;
  }
  if (typeof direccion["DetalleVia"] === "string") {
    destino["detalleVia"] = direccion["DetalleVia"];
  }
  if (typeof direccion["NumeroCruce"] === "string") {
    destino["numeroCruce"] = direccion["NumeroCruce"];
  }
  if (typeof direccion["PlacaPuerta"] === "string") {
    destino["placaPuerta"] = direccion["PlacaPuerta"];
  }
  if (Number.isSafeInteger(interior) && interior > 0) {
    destino["interior1"] = interior;
    destino["interiorTipo"] = interior;
  }
  if (typeof direccion["DetalleInterior"] === "string") {
    destino["detalleInterior"] = direccion["DetalleInterior"];
  }
}

function aplicarContactosNaturales(
  destino: Registro,
  datos: ProveedorMidMaterializado,
): void {
  const contacto = subregistro(destino, "contacto");
  const notificaciones = contactoPorProposito(datos, "NOTIFICACIONES");
  if (notificaciones?.ValorEspecifico) {
    contacto["correoElectronico"] = notificaciones.ValorEspecifico;
    contacto["confirmarCorreoElectronico"] = notificaciones.ValorEspecifico;
  }
  const telefono = contactoPorProposito(datos, "CONTACTO");
  if (telefono?.ValorEspecifico) {
    contacto["telefonoCelular"] = telefono.ValorEspecifico;
    if (telefono.Extension) {
      contacto["extensionTelefonica"] = telefono.Extension;
    }
  }
  const alterno = contactoPorProposito(datos, "CONTACTO_ALTERNO");
  if (alterno?.ValorEspecifico) {
    contacto["otroContacto"] = alterno.ValorEspecifico;
  }
  const emergencia = contactoPorProposito(datos, "EMERGENCIA");
  if (emergencia?.ValorEspecifico) {
    contacto["telefonoContactoEmergencia"] = emergencia.ValorEspecifico;
    if (emergencia.NombreContacto) {
      contacto["contactoEmergencia"] = emergencia.NombreContacto;
    }
  }
}

function aplicarContactosJuridicos(
  destino: Registro,
  datos: ProveedorMidMaterializado,
): void {
  const notificaciones = contactoPorProposito(datos, "NOTIFICACIONES");
  if (notificaciones?.ValorEspecifico) {
    destino["correoNotificaciones"] = notificaciones.ValorEspecifico;
    destino["correoNotificacionesConfirmacion"] = notificaciones.ValorEspecifico;
  }
  const telefono = contactoPorProposito(datos, "COMERCIAL")
    ?? contactoPorProposito(datos, "CONTACTO");
  if (telefono?.ValorEspecifico) {
    destino["telefonoAlterno"] = telefono.ValorEspecifico;
    if (telefono.Extension) {
      destino["extension"] = telefono.Extension;
    }
  }
  const asesor = contactoPorProposito(datos, "ASESOR");
  if (asesor?.ValorEspecifico) {
    destino["telefonoAsesor"] = asesor.ValorEspecifico;
    if (asesor.NombreContacto) {
      destino["contactoComercial"] = asesor.NombreContacto;
    }
  }
}

function opcionRespuesta(
  catalogo: OpcionCaracterizacion[],
  codigo: string | undefined,
): number | undefined {
  if (!codigo) {
    return undefined;
  }
  return idOpcionPorCodigo(catalogo, codigo);
}

export function aplicarConsultaCaracterizacionNatural(
  datos: ProveedorMidMaterializado,
  catalogos: CatalogosCaracterizacionNatural,
): Registro {
  const identificacion: Registro = {};
  const caracterizacion: Registro = {};
  const tributario: Registro = {};
  const residencia: Registro = {};
  const contacto: Registro = {};
  const afiliaciones: Registro = {};
  const actividad: Registro = {};
  const documentos: Registro = {};

  const genero = opcionRespuesta(catalogos.genero, infoOpcionPorGrupo(datos, "Grupo_6"));
  if (genero !== undefined) {
    identificacion["genero"] = genero;
  }
  const rangoEdad = opcionRespuesta(catalogos.rangoEdad ?? [], infoOpcionPorGrupo(datos, "RANGO_EDAD"));
  if (rangoEdad !== undefined) {
    identificacion["rangoEdad"] = rangoEdad;
  }
  const estadoCivil = opcionRespuesta(catalogos.estadoCivil, infoOpcionPorGrupo(datos, "Grupo_2"));
  if (estadoCivil !== undefined) {
    caracterizacion["estadoCivil"] = estadoCivil;
  }
  const grupoEtnico = opcionRespuesta(catalogos.grupoEtnico, infoOpcionPorGrupo(datos, "Grupo_3"));
  if (grupoEtnico !== undefined) {
    caracterizacion["grupoEtnico"] = grupoEtnico;
  }
  const seReconoce = opcionRespuesta(catalogos.seReconoceComo, infoOpcionPorGrupo(datos, "IDENTIDAD_GENERO"));
  if (seReconoce !== undefined) {
    caracterizacion["seReconoceComo"] = seReconoce;
  }
  const orientacion = opcionRespuesta(catalogos.orientacionSexual, infoOpcionPorGrupo(datos, "ORIENTACION_SEXUAL"));
  if (orientacion !== undefined) {
    caracterizacion["orientacionSexual"] = orientacion;
  }
  const discapacidad = opcionRespuesta(catalogos.discapacidad, infoOpcionPorGrupo(datos, "Grupo_1"));
  if (discapacidad !== undefined) {
    caracterizacion["discapacidad"] = discapacidad;
  }
  const booleanos: Array<[string, string]> = [
    ["esMigrante", "MIGRANTE"],
    ["esReincorporado", "REINCORPORADO"],
    ["esPrimeraVinculacion", "PRIMERA_VINCULACIÓN"],
    ["victimaConflictoArmado", "VICTIMA_CONFLICTO"],
    ["tieneHijos", "HIJOS"],
    ["esCabezaFamilia", "CABEZA_FAMILIA"],
    ["esPep", "PERSONA_PEP"],
    ["personasACargo", "PERSONAS_A_CARGO"],
  ];
  for (const [campo, codigo] of booleanos) {
    const valor = booleanoInfo(datos, codigo);
    if (valor !== undefined) {
      caracterizacion[campo] = valor;
    }
  }
  const numeroHijos = enteroInfo(datos, "NUMERO_HIJOS");
  if (numeroHijos !== undefined) {
    caracterizacion["numeroHijos"] = String(numeroHijos);
  }
  const declarante = booleanoInfo(datos, "DECLARANTE_RENTA");
  if (declarante !== undefined) {
    tributario["declaranteRenta"] = declarante;
  }
  const cuentaAfc = booleanoInfo(datos, "CUENTA_AFC");
  if (cuentaAfc !== undefined) {
    tributario["cuentaAfc"] = cuentaAfc;
  }
  const sitioWeb = textoInfo(datos, "SITIO_WEB");
  if (sitioWeb) {
    contacto["sitioWebPortafolio"] = sitioWeb;
  }
  const direccion = direccionRespuesta(datos);
  aplicarDireccion(residencia, direccion);
  const lugar = enteroInfo(datos, "LUGAR_RESIDENCIA");
  if (lugar !== undefined) {
    residencia["ciudadMunicipioResidencia"] = lugar;
  }
  aplicarContactosNaturales({ contacto, residencia } as Registro, datos);
  const eps = enteroInfo(datos, "EPS");
  if (eps !== undefined) {
    afiliaciones["eps"] = eps;
  }
  const afp = enteroInfo(datos, "AFP");
  if (afp !== undefined) {
    afiliaciones["afp"] = afp;
  }
  const ccf = enteroInfo(datos, "CCF");
  if (ccf !== undefined) {
    afiliaciones["ccf"] = ccf;
  }
  const contactoPago = mapaOpcional(datos["ContactoPago"]);
  if (typeof contactoPago?.["ValorEspecifico"] === "string") {
    afiliaciones["correoNotificacionesTesoreria"] = contactoPago["ValorEspecifico"];
  }
  const autorizacionGiro = booleanoInfo(datos, "AUTORIZACION_GIRO");
  if (autorizacionGiro !== undefined) {
    afiliaciones["autorizacionGiro"] = autorizacionGiro;
  }
  const principal = enteroInfo(datos, "ACTIVIDAD_PRINCIPAL");
  if (principal !== undefined) {
    actividad["actividadCiiuPrincipalId"] = principal;
  }
  const consentimiento = datos["Consentimiento"];
  if (typeof consentimiento === "boolean") {
    actividad["consentimientoExpreso"] = consentimiento;
  }
  const aplicaRup = booleanoInfo(datos, "APLICA_RUP");
  if (aplicaRup !== undefined) {
    documentos["aplicaRup"] = aplicaRup ? "si" : "no";
  }
  const perfil = arregloRegistros(datos["PerfilProveedor"])[0];
  if (perfil && Number(perfil["PerfilId"]) > 0) {
    identificacion["perfilRolPrincipal"] = Number(perfil["PerfilId"]);
  }
  return {
    identificacion,
    caracterizacion,
    tributario,
    residencia,
    contacto,
    afiliacionesFinanzas: afiliaciones,
    actividadDeclaracion: actividad,
    documentos,
  };
}

function mapaOpcional(valor: unknown): Registro | undefined {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? valor as Registro
    : undefined;
}

function idDeRelacion(valor: unknown): number | undefined {
  const mapa = mapaOpcional(valor);
  const id = mapa?.["Id"] ?? valor;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0
    ? id
    : undefined;
}

export function aplicarConsultaCaracterizacionJuridica(
  datos: ProveedorMidMaterializado,
  catalogos: CatalogosCaracterizacionJuridica,
): Registro {
  const formulario: Registro = {};
  const direccion = direccionRespuesta(datos);
  aplicarDireccion(formulario, direccion);
  aplicarContactosJuridicos(formulario, datos);
  const proveedorJuridico = mapaOpcional(datos["ProveedorJuridico"]);
  if (proveedorJuridico) {
    const procedencia = idDeRelacion(proveedorJuridico["ProcedenciaEmpresaId"]);
    if (procedencia !== undefined) {
      formulario["procedencia"] = procedencia;
    }
    const tipoConformacion = idDeRelacion(proveedorJuridico["TipoConformacionId"]);
    if (tipoConformacion !== undefined) {
      formulario["tipoConformacionLegal"] = tipoConformacion;
    }
    const regimen = idDeRelacion(proveedorJuridico["RegimenContributivo"]);
    if (regimen !== undefined) {
      formulario["regimenContributivo"] = regimen;
    }
    for (const [campoMid, campoFormulario] of [
      ["ExclusividadProducto", "exclusividadImportacion"],
      ["Pyme", "clasificacionPyme"],
      ["RegistroMercantil", "registroMercantilActivo"],
      ["SujetoRetencion", "sujetoRetencion"],
      ["AgenteRetenedor", "agenteRetenedor"],
      ["ResponsableIca", "responsableIca"],
      ["ResponsableIva", "responsableIva"],
    ] as const) {
      const valor = proveedorJuridico[campoMid];
      if (typeof valor === "boolean") {
        formulario[campoFormulario] = valor;
      }
    }
    const ciudadOrigen = idDeRelacion(proveedorJuridico["CiudadOrigenId"]);
    if (ciudadOrigen !== undefined) {
      formulario["ciudadOrigen"] = ciudadOrigen;
      if (formulario["ciudad"] === undefined) {
        formulario["ciudad"] = ciudadOrigen;
      }
    }
    const paisOrigen = idDeRelacion(proveedorJuridico["PaisOrigenId"]);
    if (paisOrigen !== undefined) {
      formulario["paisOrigen"] = paisOrigen;
    }
    if (typeof proveedorJuridico["CodigoPostal"] === "string") {
      formulario["codigoPostal"] = proveedorJuridico["CodigoPostal"];
    }
  }
  const representante = mapaOpcional(datos["Representante"]);
  if (representante) {
    const documento = arregloRegistros(representante["DatosIdentificacion"])[0];
    const tipoDocumento = idDeRelacion(documento?.["TipoDocumentoId"]);
    if (tipoDocumento !== undefined) {
      formulario["tipoDocumentoRepresentante"] = tipoDocumento;
    }
    if (typeof documento?.["Numero"] === "string") {
      formulario["documentoRepresentante"] = documento["Numero"];
    }
    const terceroRepresentante = mapaOpcional(representante["Tercero"]) ?? representante;
    for (const [campoMid, campoFormulario] of [
      ["PrimerNombre", "primerNombre"],
      ["SegundoNombre", "segundoNombre"],
      ["PrimerApellido", "primerApellido"],
      ["SegundoApellido", "segundoApellido"],
    ] as const) {
      const valor = terceroRepresentante[campoMid];
      if (typeof valor === "string" && valor.trim()) {
        formulario[campoFormulario] = valor;
      }
    }
  }
  const cargo = enteroInfo(datos, "CARGO_REPRESENTANTE");
  if (cargo !== undefined) {
    formulario["cargoRepresentante"] = cargo;
  }
  const calidad = textoInfo(datos, "CALIDAD_GRAN_CONTRIB");
  if (calidad) {
    formulario["calidadGranContribuyente"] = calidad;
  }
  const sitioWeb = textoInfo(datos, "SITIO_WEB");
  if (sitioWeb) {
    formulario["sitioWeb"] = sitioWeb;
  }
  const principal = enteroInfo(datos, "ACTIVIDAD_PRINCIPAL");
  if (principal !== undefined) {
    formulario["actividadCiiuPrincipalId"] = principal;
  }
  const tipoConformacionCuenta = idOpcionPorCodigo(
    TIPOS_CONFORMACION_CUENTA,
    textoInfo(datos, "TIPO_CONF_CUENTA") ?? "",
  );
  if (tipoConformacionCuenta !== undefined) {
    formulario["tipoConformacion"] = tipoConformacionCuenta;
  }
  const contactoPago = mapaOpcional(datos["ContactoPago"]);
  if (typeof contactoPago?.["ValorEspecifico"] === "string") {
    formulario["correoPagos"] = contactoPago["ValorEspecifico"];
    formulario["correoPagosConfirmacion"] = contactoPago["ValorEspecifico"];
  }
  const aplicaRup = booleanoInfo(datos, "APLICA_RUP");
  if (aplicaRup !== undefined) {
    formulario["tieneRup"] = aplicaRup;
  }
  const actividades = arregloRegistros(datos["ActividadEconomicaProveedor"])
    .map((item) => Number(item["ActividadEconomicaId"]))
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  if (actividades.length > 0) {
    formulario["actividadesCiiu"] = actividades;
  }
  const descripcion = datos["DescripcionPortafolio"];
  if (typeof descripcion === "string" && descripcion.trim()) {
    formulario["descripcionServicios"] = descripcion;
  }
  const consentimiento = datos["Consentimiento"];
  if (typeof consentimiento === "boolean") {
    formulario["aceptaTratamiento"] = consentimiento;
  }
  return formulario;
}
