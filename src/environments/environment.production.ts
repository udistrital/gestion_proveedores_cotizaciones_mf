export const environment = {
  production: true,

  AUTENTICACION_MID_SERVICE:
    "https://autenticacion.portaloas.udistrital.edu.co/apioas/autenticacion_mid/v1/",
  GESTION_PERSONAS_MID_SERVICE: "PENDIENTE_CONFIGURAR",
  MID_TIPO_CONTRIBUYENTE_NATURAL: 1,
  MID_TIPO_CONTRIBUYENTE_JURIDICA: 2,
  MID_TIPO_DOCUMENTO_NIT: 7,
  OIKOS_SERVICE:
    "https://autenticacion.portaloas.udistrital.edu.co/apioas/oikos_crud_api/v2/",
  PARAMETROS_SERVICE:
    "https://autenticacion.portaloas.udistrital.edu.co/apioas/parametros/v1/",
  TERCEROS_SERVICE:
    "https://autenticacion.portaloas.udistrital.edu.co/apioas/terceros_crud/v1/",
  UBICACIONES_SERVICE:
    "https://autenticacion.portaloas.udistrital.edu.co/apioas/ubicaciones_crud/v2/",
  GESTOR_DOCUMENTAL_SERVICE:
    "https://autenticacion.portaloas.udistrital.edu.co/apioas/gestor_documental_mid/v1/",
  GESTION_PROVEEDORES_SERVICE:
    "https://autenticacion.portaloas.udistrital.edu.co/apioas/gestion_proveedores_crud/v1/",
  UNGM_UNSPSC_SERVICE: "https://www.ungm.org/API/UNSPSCs",

  /* Worker de pdf.js servido desde el propio despliegue (evita el CDN). */
  PDF_WORKER_URL:
    "https://agoracore.portaloas.udistrital.edu.co/assets/pdf.worker.min.mjs",

  /* API pública de días festivos (Nager.Date v3). */
  CALENDARIO_FESTIVOS_URL:
    "https://date.nager.at/api/v3/PublicHolidays",

  /*
   * Roles del módulo tal como los entrega el proveedor de identidad (token
   * del Root). `core/constants/roles.const.ts` los usa como única fuente:
   * si el token empieza a entregar otro literal, se cambia aquí y no en el
   * código.
   */
  ROL: {
    PROVEEDOR: "PROVEEDOR",
    JEFE_DEPENDENCIA: "JEFE_DEPENDENCIA",
    ORDENADOR_DEL_GASTO: "ORDENADOR_DEL_GASTO",
  } as const,
  /* Roles que pueden crear y editar solicitudes de cotización. */
  ROLES_CREACION: {
    SOLICITUD: ["JEFE_DEPENDENCIA", "ORDENADOR_DEL_GASTO"],
  },

  /*
   * Tipos de documento del gestor documental (documentos_crud). Definen la
   * ruta en Nuxeo y se envían en `IdTipoDocumento` al subir el archivo.
   */
  TIPO_DOCUMENTO: {
    PROVEEDORES: 207,
    COTIZACIONES: 208,
  },

  /*
   * Tipos de documento de soporte en parametros_crud. Se guardan
   * en `proveedores.documento.tipo_documento_id`.
   *
   * Catálogo: Gestión de Proveedores / TIP_DOC_PROV.
   * IDs creados en el parametros_crud de intranet de pruebas. Si producción
   * usa otra base de parámetros, confirmar los IDs con
   * agora_documentacion/docs/tipo-documento-proveedores/03_verificacion_tipo_documento_proveedores.sql.
   */
  TIPO_DOCUMENTO_PROVEEDOR: {
    RUT: 8451,
    RUP: 8452,
    DECLARACION_RENTA: 8453,
  },
};
