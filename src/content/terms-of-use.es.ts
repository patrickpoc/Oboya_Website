import type { TermsSection } from "@/content/terms-of-use";

export const TERMS_UPDATED = "14 de septiembre de 2026";
export const TERMS_HERO_TITLE = "Términos de Uso";
export const TERMS_HERO_BODY =
  "Lea atentamente estos Términos de Uso antes de acceder o utilizar los sitios web, plataformas digitales, tiendas en línea, aplicaciones, catálogos de productos, servicios y demás servicios digitales operados por OBOYA HORTICULTURE SOLUTIONS TRADING FZCO y/o sus filiales, afiliadas o entidades autorizadas aplicables (conjuntamente, “Oboya”, “nosotros” o “nuestro”).";
export const TERMS_PRIVACY_NOTE =
  "Para preguntas sobre datos personales y privacidad, consulte la Política de Privacidad aplicable y la información de contacto legal.";

export const TERMS_INTRO: string[] = [
  "Estos Términos de Uso (los “Términos”) regulan su acceso y uso de los sitios web y servicios digitales de Oboya (conjuntamente, la “Plataforma”).",
  "Al acceder, navegar, registrar una cuenta, enviar información, solicitar una cotización, realizar un pedido o utilizar de cualquier otro modo la Plataforma, usted reconoce haber leído y entendido estos Términos y las políticas aplicables a las que se hace referencia en ellos, y acepta quedar vinculado por los mismos.",
  "Si no está de acuerdo con estos Términos, no debe acceder a la Plataforma ni utilizarla.",
  "Estos Términos se aplican a los usuarios que accedan a la Plataforma desde América del Norte, América del Sur, Europa, Asia, África y otras jurisdicciones en las que la Plataforma esté disponible. Determinados servicios, productos, funciones, métodos de pago, opciones de entrega y disposiciones legales pueden variar según el país o la región en que usted se encuentre.",
];

export const TERMS_SECTIONS: TermsSection[] = [
  {
    title: "1. Acerca de Oboya",
    blocks: [
      {
        type: "p",
        text: "Oboya Horticulture es una empresa internacional de horticultura que ofrece productos y soluciones para productores profesionales, viveros, minoristas, distribuidores, mayoristas, floristas, empresas agrícolas y otros clientes del sector hortícola.",
      },
      {
        type: "p",
        text: "La Plataforma puede proporcionar información sobre los productos, soluciones, servicios, proyectos, instalaciones y actividades empresariales de Oboya.",
      },
      {
        type: "p",
        text: "Según la ubicación del usuario y la estructura comercial aplicable, la Plataforma también puede ofrecer funciones para consultas de productos, solicitudes de cotización, registro de cuentas, compras, actividades de marketplace y comunicación entre compradores y vendedores.",
      },
      {
        type: "p",
        text: "La entidad de Oboya concreta responsable de una transacción o servicio determinado puede variar según el país del cliente, el producto, el destino de entrega y el acuerdo comercial.",
      },
    ],
  },
  {
    title: "2. Aceptación de estos Términos",
    blocks: [
      { type: "p", text: "Al utilizar la Plataforma, usted confirma que:" },
      {
        type: "letters",
        items: [
          "tiene la capacidad jurídica necesaria para aceptar estos Términos conforme a las leyes que le sean aplicables;",
          "si utiliza la Plataforma en nombre de una empresa, organización u otra persona jurídica, tiene autoridad para vincular a dicha entidad;",
          "la información que facilita a Oboya es exacta, completa y actual;",
          "cumplirá todas las leyes y reglamentos aplicables al utilizar la Plataforma; y",
          "utilizará la Plataforma únicamente con fines lícitos y legítimos.",
        ],
      },
      {
        type: "p",
        text: "Si la legislación local exige una edad mínima distinta u otro requisito de elegibilidad, dicho requisito se aplicará en la medida exigida por la ley.",
      },
    ],
  },
  {
    title: "3. Disponibilidad internacional",
    blocks: [
      {
        type: "p",
        text: "Oboya opera a escala internacional y la Plataforma puede ser accesible desde múltiples países y regiones.",
      },
      {
        type: "p",
        text: "No obstante, la disponibilidad de productos, servicios, precios, métodos de pago, opciones de entrega, autorizaciones regulatorias, certificaciones, garantías y otras funciones puede diferir entre jurisdicciones.",
      },
      {
        type: "p",
        text: "Oboya no declara que todos los productos, servicios o funciones disponibles a través de la Plataforma sean adecuados, estén autorizados, certificados, registrados o disponibles para su uso en todos los países.",
      },
      {
        type: "p",
        text: "Los usuarios son responsables de cumplir las leyes y reglamentos locales aplicables relativos a la compra, importación, distribución, reventa, transporte, almacenamiento o uso de los productos.",
      },
      { type: "p", text: "Cuando proceda, podrán aplicarse condiciones adicionales específicas de cada país." },
    ],
  },
  {
    title: "4. Cuentas de usuario",
    blocks: [
      {
        type: "p",
        text: "Determinadas áreas o funciones de la Plataforma pueden requerir la creación de una cuenta.",
      },
      { type: "p", text: "Usted es responsable de:" },
      {
        type: "ul",
        items: [
          "facilitar información de registro exacta;",
          "mantener la confidencialidad de sus credenciales de acceso;",
          "mantener actualizada la información de la empresa y de contacto;",
          "restringir el acceso no autorizado a su cuenta;",
          "todas las actividades realizadas a través de su cuenta; y",
          "notificar sin demora a Oboya si sospecha un acceso o uso no autorizado.",
        ],
      },
      {
        type: "p",
        text: "No puede crear una cuenta con información falsa, suplantar a otra persona o empresa, ni crear una cuenta con fines fraudulentos o ilícitos.",
      },
      {
        type: "p",
        text: "Oboya puede suspender o cancelar una cuenta cuando considere razonablemente que se ha utilizado en contravención de estos Términos, de la ley aplicable o de los intereses o la seguridad de la Plataforma.",
      },
    ],
  },
  {
    title: "5. Uso empresarial y B2B",
    blocks: [
      {
        type: "p",
        text: "La Plataforma puede estar destinada principalmente a usuarios profesionales y de empresa a empresa (B2B).",
      },
      {
        type: "p",
        text: "Cuando acceda a la Plataforma o la utilice en nombre de una empresa, usted declara que está autorizado para actuar en nombre de dicha empresa.",
      },
      {
        type: "p",
        text: "Podrá exigirse a los clientes empresariales que faciliten información que incluya, cuando proceda:",
      },
      {
        type: "ul",
        items: [
          "denominación de la persona jurídica;",
          "número de registro o de identificación fiscal;",
          "datos de facturación;",
          "datos de entrega;",
          "datos de contacto;",
          "sector empresarial;",
          "representantes autorizados; y",
          "otra información razonablemente necesaria para prestar los servicios solicitados.",
        ],
      },
      {
        type: "p",
        text: "Oboya puede verificar la información empresarial antes de prestar determinados servicios o completar determinadas transacciones.",
      },
    ],
  },
  {
    title: "6. Información sobre productos",
    blocks: [
      {
        type: "p",
        text: "Oboya procura ofrecer información exacta y útil sobre sus productos y soluciones.",
      },
      {
        type: "p",
        text: "No obstante, las imágenes de los productos, los colores, las dimensiones, las especificaciones, la información técnica, la disponibilidad, el embalaje y demás información mostrada en la Plataforma pueden estar sujetos a cambios.",
      },
      {
        type: "p",
        text: "Los colores mostrados en pantallas digitales también pueden diferir del aspecto real de los productos físicos.",
      },
      {
        type: "p",
        text: "Salvo que se indique expresamente lo contrario, la información presentada en la Plataforma no constituye una garantía de que un producto, especificación, certificación, cantidad o función determinados estarán disponibles en el momento de la compra o la entrega.",
      },
      {
        type: "p",
        text: "Las especificaciones técnicas y la documentación de producto suministradas para un pedido o una cotización concretos pueden prevalecer sobre la información general presentada en la Plataforma.",
      },
    ],
  },
  {
    title: "7. Cotizaciones e información comercial",
    blocks: [
      {
        type: "p",
        text: "Determinados productos o servicios pueden estar disponibles únicamente mediante cotización o consulta comercial.",
      },
      {
        type: "p",
        text: "El envío de una solicitud de cotización no constituye necesariamente un pedido ni crea una obligación vinculante para Oboya de suministrar los productos solicitados.",
      },
      { type: "p", text: "Una cotización puede estar sujeta a:" },
      {
        type: "ul",
        items: [
          "disponibilidad de productos;",
          "cantidades mínimas de pedido;",
          "disponibilidad geográfica;",
          "transporte y logística;",
          "impuestos y aranceles aplicables;",
          "condiciones de pago;",
          "tipos de cambio;",
          "requisitos regulatorios;",
          "aprobación de crédito; y",
          "otras condiciones comerciales.",
        ],
      },
      {
        type: "p",
        text: "Una cotización solo será vinculante cuando la entidad de Oboya aplicable la confirme expresamente de conformidad con las condiciones comerciales aplicables.",
      },
    ],
  },
  {
    title: "8. Pedidos y compras",
    blocks: [
      {
        type: "p",
        text: "Cuando exista la funcionalidad de compra en línea, podrán aplicarse condiciones comerciales adicionales a la transacción.",
      },
      {
        type: "p",
        text: "Un pedido enviado a través de la Plataforma puede estar sujeto a la aceptación y confirmación de Oboya o del vendedor aplicable.",
      },
      {
        type: "p",
        text: "Oboya se reserva el derecho, cuando lo permita la ley aplicable, de rechazar, cancelar o modificar un pedido cuando:",
      },
      {
        type: "ul",
        items: [
          "el producto solicitado no esté disponible;",
          "exista un error evidente de precio o de información del producto;",
          "el pago no pueda procesarse correctamente;",
          "no pueda verificarse la información requerida del cliente;",
          "la entrega no pueda completarse razonablemente;",
          "se apliquen restricciones regulatorias o legales; o",
          "la transacción parezca fraudulenta o no autorizada.",
        ],
      },
      {
        type: "p",
        text: "El precio aplicable, los impuestos, los gastos de entrega, las condiciones de pago y demás condiciones comerciales se comunicarán durante el proceso de compra o cotización correspondiente.",
      },
    ],
  },
  {
    title: "9. Marketplace y vendedores terceros",
    blocks: [
      {
        type: "p",
        text: "Cuando la Plataforma funcione como marketplace, los productos pueden ser ofrecidos por Oboya, sus filiales, afiliadas, socios, proveedores, distribuidores u otros vendedores terceros autorizados.",
      },
      {
        type: "p",
        text: "Cuando proceda, la identidad del vendedor se comunicará durante el proceso de compra.",
      },
      {
        type: "p",
        text: "Cada vendedor es responsable de la exactitud de la información que facilite sobre sus productos, incluidas las especificaciones, la disponibilidad, los precios, la documentación y demás información comercial aplicables.",
      },
      {
        type: "p",
        text: "Cuando una transacción se celebre directamente entre un comprador y un vendedor tercero, el vendedor aplicable podrá ser responsable del cumplimiento de las obligaciones contractuales del vendedor.",
      },
      {
        type: "p",
        text: "Oboya puede proporcionar la infraestructura tecnológica a través de la cual compradores y vendedores se comunican, envían consultas, solicitan cotizaciones o realizan transacciones.",
      },
      {
        type: "p",
        text: "Las responsabilidades concretas de Oboya, del vendedor y del comprador pueden establecerse con mayor detalle en las condiciones comerciales o de vendedor aplicables.",
      },
    ],
  },
  {
    title: "10. Pagos",
    blocks: [
      {
        type: "p",
        text: "Cuando exista la funcionalidad de pago, los pagos podrán procesarse a través de proveedores de servicios de pago terceros.",
      },
      {
        type: "p",
        text: "Los métodos de pago y las monedas disponibles pueden variar según la ubicación del cliente y la transacción aplicable.",
      },
      {
        type: "p",
        text: "Al enviar información de pago, usted declara que está autorizado a utilizar el método de pago correspondiente.",
      },
      {
        type: "p",
        text: "Oboya puede utilizar procesadores de pago terceros, entidades financieras, servicios de prevención del fraude y otros proveedores de servicios para procesar o facilitar las transacciones.",
      },
      {
        type: "p",
        text: "Por lo general, Oboya no almacena directamente la información completa de las tarjetas de pago cuando el procesamiento del pago está a cargo de un proveedor de pagos tercero especializado.",
      },
      { type: "p", text: "Podrán aplicarse condiciones de pago adicionales a transacciones específicas." },
    ],
  },
  {
    title: "11. Impuestos, aranceles y requisitos de importación",
    blocks: [
      {
        type: "p",
        text: "Los clientes son responsables de los impuestos, aranceles, cargos aduaneros, tasas de importación y demás cargas gubernamentales aplicables a sus transacciones, salvo que se indique expresamente lo contrario.",
      },
      {
        type: "p",
        text: "En las transacciones internacionales, el cliente puede ser responsable de cumplir los requisitos de importación y aduaneros aplicables en el país de destino.",
      },
      {
        type: "p",
        text: "Los productos pueden estar sujetos a distintos requisitos regulatorios según el país de destino.",
      },
      {
        type: "p",
        text: "Oboya no garantiza que un producto disponible en una jurisdicción pueda importarse, distribuirse o utilizarse legalmente en otra jurisdicción.",
      },
    ],
  },
  {
    title: "12. Envío y entrega",
    blocks: [
      { type: "p", text: "Las condiciones de entrega pueden variar según:" },
      {
        type: "ul",
        items: [
          "el país de destino;",
          "el producto;",
          "el vendedor;",
          "el método de envío;",
          "la cantidad del pedido;",
          "la disponibilidad;",
          "los Incoterms aplicables;",
          "los trámites aduaneros; y",
          "otras condiciones comerciales.",
        ],
      },
      {
        type: "p",
        text: "Las fechas de entrega estimadas se facilitan a título orientativo, salvo que se acuerde expresamente que son vinculantes.",
      },
      {
        type: "p",
        text: "Los retrasos causados por las aduanas, los transportistas, las autoridades gubernamentales, los supuestos de fuerza mayor o circunstancias ajenas al control razonable de Oboya pueden afectar a los plazos de entrega.",
      },
      {
        type: "p",
        text: "Las responsabilidades específicas de entrega se establecerán en el pedido, la cotización, el acuerdo comercial o las condiciones de envío aplicables.",
      },
    ],
  },
  {
    title: "13. Devoluciones, cancelaciones y reembolsos",
    blocks: [
      {
        type: "p",
        text: "Las devoluciones, cancelaciones, sustituciones, reembolsos y reclamaciones relativas a los productos se regirán por las condiciones del pedido aplicables y por las leyes imperativas de la jurisdicción que rija la transacción correspondiente.",
      },
      {
        type: "p",
        text: "Las transacciones entre empresas pueden estar sujetas a condiciones comerciales distintas de las aplicables a los consumidores.",
      },
      {
        type: "p",
        text: "Nada de lo dispuesto en estos Términos pretende excluir o restringir derechos legales imperativos que no puedan excluirse ni restringirse lícitamente.",
      },
      {
        type: "p",
        text: "Cuando un producto sea defectuoso, esté dañado, se haya suministrado incorrectamente o sea objeto de una reclamación válida, el cliente deberá ponerse en contacto con Oboya o con el vendedor aplicable mediante la información de contacto facilitada con la transacción.",
      },
    ],
  },
  {
    title: "14. Propiedad intelectual",
    blocks: [
      {
        type: "p",
        text: "Todo el contenido disponible a través de la Plataforma, incluidos, sin limitación:",
      },
      {
        type: "ul",
        items: [
          "las marcas de Oboya;",
          "los logotipos;",
          "los nombres comerciales;",
          "los nombres de productos;",
          "las fotografías;",
          "los vídeos;",
          "las ilustraciones;",
          "los gráficos;",
          "los textos;",
          "las descripciones de productos;",
          "los catálogos;",
          "la documentación técnica;",
          "el software;",
          "las interfaces;",
          "las bases de datos;",
          "los diseños;",
          "las maquetaciones; y",
          "otros materiales",
        ],
      },
      {
        type: "p",
        text: "es propiedad de Oboya, de sus afiliadas, licenciantes u otros titulares de derechos autorizados y está protegido por las leyes de propiedad intelectual aplicables.",
      },
      {
        type: "p",
        text: "Salvo cuando Oboya o la ley aplicable lo permitan expresamente, usted no puede:",
      },
      {
        type: "ul",
        items: [
          "reproducir;",
          "modificar;",
          "distribuir;",
          "publicar;",
          "transmitir;",
          "vender;",
          "licenciar;",
          "crear obras derivadas de;",
          "explotar comercialmente; o",
          "utilizar de cualquier otro modo",
        ],
      },
      {
        type: "p",
        text: "la Plataforma o su contenido sin autorización previa.",
      },
      {
        type: "p",
        text: "Usted puede acceder al contenido de la Plataforma y utilizarlo para fines empresariales internos legítimos relacionados con la evaluación o la compra de productos de Oboya, siempre que dicho uso no infrinja los derechos de propiedad intelectual de Oboya.",
      },
    ],
  },
  {
    title: "15. Contenido enviado por los usuarios",
    blocks: [
      {
        type: "p",
        text: "Los usuarios pueden tener la oportunidad de enviar información, reseñas de productos, comentarios, fotografías, documentos, consultas, información empresarial u otros materiales (“Contenido del Usuario”).",
      },
      { type: "p", text: "Al enviar Contenido del Usuario, usted declara que:" },
      {
        type: "letters",
        items: [
          "tiene los derechos y la autoridad necesarios para enviar el contenido;",
          "el contenido es exacto según su leal saber y entender;",
          "el contenido no infringe los derechos de ningún tercero; y",
          "el contenido no infringe la ley aplicable ni estos Términos.",
        ],
      },
      {
        type: "p",
        text: "Usted concede a Oboya una licencia no exclusiva, mundial y libre de regalías para alojar, reproducir, mostrar, adaptar, dar formato y utilizar de cualquier otro modo el Contenido del Usuario en la medida razonablemente necesaria para operar, prestar, mejorar, comunicar y promocionar la Plataforma y los servicios de Oboya.",
      },
      {
        type: "p",
        text: "Oboya puede eliminar o restringir el Contenido del Usuario que considere razonablemente que infringe estos Términos, la ley aplicable o los derechos de Oboya o de terceros.",
      },
    ],
  },
  {
    title: "16. Conducta prohibida",
    blocks: [
      { type: "p", text: "Usted se compromete a no utilizar la Plataforma para:" },
      {
        type: "ul",
        items: [
          "infringir leyes o reglamentos aplicables;",
          "suplantar a otra persona u organización;",
          "facilitar información falsa o engañosa;",
          "obtener acceso no autorizado a cuentas o sistemas;",
          "interferir en el funcionamiento o la seguridad de la Plataforma;",
          "introducir malware, virus u otro código dañino;",
          "realizar transacciones fraudulentas;",
          "manipular precios, pedidos, reseñas, clasificaciones u otras funciones de la Plataforma;",
          "extraer, recopilar o recabar sistemáticamente información de la Plataforma sin autorización;",
          "utilizar sistemas automatizados, bots, arañas, scripts o herramientas similares, salvo cuando estén expresamente autorizados;",
          "infringir la propiedad intelectual u otros derechos;",
          "cargar contenido ilícito, difamatorio, discriminatorio, de odio, amenazante o de otro modo prohibido;",
          "enviar correo no deseado, mensajes de phishing o publicidad no autorizada;",
          "intentar eludir la seguridad o los controles de acceso de la Plataforma;",
          "utilizar la Plataforma para competir deslealmente con Oboya mediante la extracción o explotación no autorizada de los datos de la Plataforma;",
          "interferir en el acceso de otro usuario a la Plataforma; o",
          "utilizar la Plataforma con cualquier fin ilícito o fraudulento.",
        ],
      },
      {
        type: "p",
        text: "Oboya puede adoptar las medidas oportunas, incluida la suspensión o cancelación de cuentas, la eliminación de contenido, la cancelación de transacciones y la denuncia ante las autoridades competentes cuando sea exigible o apropiado.",
      },
    ],
  },
  {
    title: "17. Protección de datos y privacidad",
    blocks: [
      {
        type: "p",
        text: "El uso de la Plataforma puede implicar la recopilación y el tratamiento de información personal.",
      },
      {
        type: "p",
        text: "La recopilación, el uso, el almacenamiento, la divulgación y demás tratamientos de datos personales por parte de Oboya se rigen por la Política de Privacidad aplicable y por las leyes imperativas de protección de datos aplicables a la actividad de tratamiento correspondiente.",
      },
      {
        type: "p",
        text: "Dado que Oboya opera a escala internacional, la información personal puede, cuando lo permita la ley y con las garantías adecuadas, tratarse o transferirse entre los países en los que operan Oboya, sus afiliadas, proveedores de servicios o socios comerciales.",
      },
      {
        type: "p",
        text: "Los usuarios deben consultar la Política de Privacidad aplicable para obtener información sobre:",
      },
      {
        type: "ul",
        items: [
          "las categorías de datos personales recopilados;",
          "los fines del tratamiento;",
          "las bases jurídicas;",
          "la conservación de los datos;",
          "las transferencias internacionales;",
          "los encargados del tratamiento terceros;",
          "los derechos de los usuarios; y",
          "la información de contacto aplicable.",
        ],
      },
      {
        type: "p",
        text: "Cuando la legislación local reconozca derechos imperativos de protección de datos, estos Términos no los limitarán.",
      },
    ],
  },
  {
    title: "18. Servicios de terceros",
    blocks: [
      {
        type: "p",
        text: "La Plataforma puede utilizar o integrar servicios, tecnologías, aplicaciones, procesadores de pago, proveedores de logística, servicios de analítica, servicios de comunicación, proveedores de alojamiento u otras tecnologías de terceros.",
      },
      {
        type: "p",
        text: "Los servicios de terceros pueden regirse por sus propios términos y políticas de privacidad.",
      },
      {
        type: "p",
        text: "Oboya no es responsable del funcionamiento independiente, la disponibilidad, el contenido, las políticas ni las prácticas de los servicios de terceros, salvo en la medida exigida por la ley aplicable.",
      },
    ],
  },
  {
    title: "19. Enlaces externos",
    blocks: [
      {
        type: "p",
        text: "La Plataforma puede contener enlaces a sitios web o recursos operados por terceros.",
      },
      {
        type: "p",
        text: "Dichos enlaces se facilitan por comodidad y no constituyen necesariamente un respaldo por parte de Oboya.",
      },
      {
        type: "p",
        text: "Oboya no es responsable de la disponibilidad, el contenido, la seguridad, las prácticas de privacidad, los productos o los servicios de los sitios web de terceros.",
      },
      {
        type: "p",
        text: "Los usuarios deben revisar los términos y las políticas de privacidad aplicables de los sitios web de terceros antes de utilizarlos.",
      },
    ],
  },
  {
    title: "20. Disponibilidad de la Plataforma",
    blocks: [
      {
        type: "p",
        text: "Oboya procura mantener una Plataforma fiable y segura, pero no garantiza que la Plataforma esté siempre:",
      },
      {
        type: "ul",
        items: [
          "disponible;",
          "libre de interrupciones;",
          "libre de errores;",
          "segura;",
          "actualizada; o",
          "libre de defectos.",
        ],
      },
      {
        type: "p",
        text: "La Plataforma puede no estar disponible ocasionalmente por tareas de mantenimiento, actualizaciones, problemas técnicos, incidentes de seguridad, fallos de telecomunicaciones o circunstancias ajenas al control razonable de Oboya.",
      },
      {
        type: "p",
        text: "Oboya puede modificar, suspender, interrumpir o restringir cualquier parte de la Plataforma cuando sea razonablemente necesario, con sujeción a la ley aplicable.",
      },
    ],
  },
  {
    title: "21. Exclusión de garantías",
    blocks: [
      {
        type: "p",
        text: "En la máxima medida permitida por la ley aplicable, la Plataforma y su contenido se ofrecen “TAL CUAL” y “SEGÚN DISPONIBILIDAD”.",
      },
      {
        type: "p",
        text: "Oboya no garantiza que la Plataforma satisfaga los requisitos de todos los usuarios ni que toda la información disponible a través de la Plataforma sea siempre completa, exacta, actual o libre de errores.",
      },
      {
        type: "p",
        text: "Nada de lo dispuesto en estos Términos excluye o limita ninguna garantía, derecho legal o protección del consumidor que no pueda excluirse o limitarse legalmente conforme a la ley aplicable.",
      },
      {
        type: "p",
        text: "Las garantías específicas de los productos o las protecciones legales se regirán por las condiciones del producto aplicables, el acuerdo comercial o la ley imperativa.",
      },
    ],
  },
  {
    title: "22. Limitación de responsabilidad",
    blocks: [
      {
        type: "p",
        text: "En la máxima medida permitida por la ley aplicable, Oboya no será responsable de las pérdidas o daños derivados de:",
      },
      {
        type: "ul",
        items: [
          "el uso no autorizado de la Plataforma por parte de un usuario;",
          "información inexacta facilitada por un usuario;",
          "actos u omisiones de vendedores terceros;",
          "sitios web o servicios de terceros;",
          "interrupciones causadas por circunstancias ajenas al control razonable de Oboya;",
          "fallos de telecomunicaciones o de internet;",
          "accesos no autorizados causados por la falta de protección de las credenciales de la cuenta por parte del usuario; o",
          "la confianza depositada en información que no tenía por objeto constituir un compromiso comercial vinculante.",
        ],
      },
      {
        type: "p",
        text: "Nada de lo dispuesto en estos Términos excluye o limita la responsabilidad que no pueda excluirse o limitarse lícitamente conforme a la ley aplicable, incluida la responsabilidad derivada de protecciones legales imperativas.",
      },
      {
        type: "p",
        text: "Cuando un acuerdo comercial, pedido, garantía u otro documento contractual específico establezca disposiciones de responsabilidad distintas, dichas disposiciones podrán regir la transacción correspondiente.",
      },
    ],
  },
  {
    title: "23. Indemnización",
    blocks: [
      {
        type: "p",
        text: "En la medida permitida por la ley aplicable, usted se compromete a indemnizar y mantener indemne a Oboya, sus filiales, afiliadas, directores, administradores, empleados, agentes, licenciantes y proveedores de servicios frente a reclamaciones, pérdidas, responsabilidades, daños, costes y gastos razonables derivados de:",
      },
      {
        type: "letters",
        items: [
          "su incumplimiento de estos Términos;",
          "su uso ilícito o no autorizado de la Plataforma;",
          "su infracción de derechos de terceros;",
          "el Contenido del Usuario enviado por usted; o",
          "su conducta fraudulenta, negligente o no autorizada.",
        ],
      },
      {
        type: "p",
        text: "Esta disposición no se aplica en la medida en que la reclamación correspondiente derive de una conducta propia de Oboya de la que esta sea legalmente responsable.",
      },
    ],
  },
  {
    title: "24. Suspensión y cancelación",
    blocks: [
      {
        type: "p",
        text: "Oboya puede suspender o cancelar el acceso a la Plataforma o a una cuenta cuando sea razonablemente necesario para:",
      },
      {
        type: "ul",
        items: [
          "proteger la Plataforma;",
          "prevenir el fraude o el abuso;",
          "investigar presuntas infracciones;",
          "cumplir requisitos legales;",
          "proteger a los usuarios o a terceros; o",
          "hacer cumplir estos Términos.",
        ],
      },
      {
        type: "p",
        text: "Cuando lo exija la ley aplicable, Oboya facilitará el aviso adecuado u otras garantías procedimentales.",
      },
      {
        type: "p",
        text: "La cancelación no afecta a los derechos u obligaciones surgidos con anterioridad a la misma ni a las disposiciones que, por su naturaleza, deban subsistir tras la cancelación.",
      },
    ],
  },
  {
    title: "25. Fuerza mayor",
    blocks: [
      {
        type: "p",
        text: "Oboya no será responsable de los retrasos o incumplimientos causados por circunstancias ajenas a su control razonable, incluidos, cuando proceda:",
      },
      {
        type: "ul",
        items: [
          "desastres naturales;",
          "pandemias;",
          "guerra;",
          "terrorismo;",
          "disturbios civiles;",
          "actuaciones gubernamentales;",
          "sanciones;",
          "restricciones comerciales;",
          "conflictos laborales;",
          "interrupciones del transporte;",
          "interrupciones de la cadena de suministro;",
          "fallos de telecomunicaciones;",
          "cortes de suministro eléctrico;",
          "incidentes cibernéticos; u",
          "otros hechos que razonablemente no pudieran haberse evitado o superado.",
        ],
      },
    ],
  },
  {
    title: "26. Controles de exportación y sanciones",
    blocks: [
      {
        type: "p",
        text: "Los usuarios deben cumplir la normativa aplicable en materia de control de exportaciones, aduanas, sanciones comerciales e importaciones.",
      },
      {
        type: "p",
        text: "Oboya puede rechazar, suspender o cancelar una transacción cuando sea necesario para cumplir las sanciones, los controles de exportación, las restricciones comerciales u otros requisitos legales aplicables.",
      },
      {
        type: "p",
        text: "Los usuarios no pueden utilizar la Plataforma ni los productos de Oboya en contravención de las restricciones aplicables al comercio internacional.",
      },
    ],
  },
  {
    title: "27. Modificaciones de estos Términos",
    blocks: [
      { type: "p", text: "Oboya puede actualizar estos Términos periódicamente." },
      {
        type: "p",
        text: "Cuando se realicen cambios sustanciales, Oboya podrá avisar a través de la Plataforma o por otros medios razonables cuando lo exija la ley aplicable.",
      },
      {
        type: "p",
        text: "Los Términos actualizados indicarán la fecha de su última revisión.",
      },
      {
        type: "p",
        text: "El uso continuado de la Plataforma tras la fecha de entrada en vigor de los Términos actualizados constituye la aceptación de los mismos en la medida permitida por la ley aplicable.",
      },
    ],
  },
  {
    title: "28. Divisibilidad",
    blocks: [
      {
        type: "p",
        text: "Si una autoridad competente determina que alguna disposición de estos Términos es inválida, ilegal o inejecutable, dicha disposición se interpretará o modificará en la mínima medida necesaria para hacerla ejecutable cuando sea legalmente posible.",
      },
      {
        type: "p",
        text: "Las demás disposiciones seguirán plenamente vigentes y en vigor.",
      },
    ],
  },
  {
    title: "29. Ausencia de renuncia",
    blocks: [
      {
        type: "p",
        text: "La falta de exigencia por parte de Oboya del cumplimiento de cualquier disposición de estos Términos no constituye una renuncia a su derecho a exigir dicha disposición en el futuro.",
      },
    ],
  },
  {
    title: "30. Acuerdo íntegro",
    blocks: [
      {
        type: "p",
        text: "Estos Términos, junto con la Política de Privacidad, los Términos del Vendedor, los Términos de Venta, la cotización, la confirmación de pedido, el acuerdo comercial u otros términos aplicables, constituyen el acuerdo que rige el uso correspondiente de la Plataforma o la transacción.",
      },
      {
        type: "p",
        text: "Cuando se apliquen documentos distintos a la misma transacción, el acuerdo comercial aplicable o las condiciones específicas del pedido podrán prevalecer sobre estos Términos generales en la medida de cualquier incoherencia.",
      },
    ],
  },
  {
    title: "31. Legislación aplicable y jurisdicción",
    blocks: [
      {
        type: "p",
        text: "Estos Términos se interpretarán y aplicarán de conformidad con las leyes aplicables a la entidad de Oboya y a la transacción correspondientes, sin perjuicio de las disposiciones imperativas de la ley aplicable al usuario.",
      },
      {
        type: "p",
        text: "Para las transacciones realizadas a través de una filial o entidad jurídica concreta de Oboya, el acuerdo comercial aplicable podrá establecer la ley aplicable y la jurisdicción competente.",
      },
      {
        type: "p",
        text: "Nada de lo dispuesto en estos Términos pretende privar a los consumidores u otros usuarios protegidos de los derechos o protecciones imperativos reconocidos por las leyes de su país de residencia.",
      },
    ],
  },
  {
    title: "32. Idioma",
    blocks: [
      {
        type: "p",
        text: "La Plataforma y estos Términos pueden estar disponibles en varios idiomas.",
      },
      {
        type: "p",
        text: "Cuando se faciliten traducciones, su finalidad es facilitar la comprensión.",
      },
      {
        type: "p",
        text: "En caso de conflicto entre versiones lingüísticas, prevalecerá el acuerdo comercial aplicable o la versión jurídicamente vinculante indicada por Oboya, siempre con sujeción a la ley local imperativa.",
      },
    ],
  },
  {
    title: "33. Contacto",
    blocks: [
      {
        type: "p",
        text: "Para preguntas sobre estos Términos, la Plataforma o los servicios digitales de Oboya, póngase en contacto con:",
      },
      { type: "contact" },
    ],
  },
];
