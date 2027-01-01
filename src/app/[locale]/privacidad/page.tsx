const PRIVACY_DATE = { es: "31 de diciembre de 2026", en: "December 31, 2026" };
import { AdvertisingPreferences } from "@/components/privacy/advertising-preferences";
import { Link } from "@/i18n/navigation";
import { LegalDocument, type LegalSection } from "@/components/legal/legal-document";
import { metadatosDePantalla } from "@/lib/seo/alternates";

const ES_SECTIONS: LegalSection[] = [
  {
    "id": "responsable",
    "h": "1. Responsable y alcance",
    "body": [
      {
        "k": "p",
        "text": "La Plataforma la opera **3-102-371809 SOCIEDAD DE RESPONSABILIDAD LIMITADA**, conocida comercialmente como **ContrataCR**, cédula jurídica **3-102-371809**, inscrita en el Registro Nacional de Costa Rica el 16 de diciembre de 2026, con domicilio en **Mercedes, Atenas, Alajuela, Costa Rica**. Contacto: **soporte@contratacr.com**. Esta sociedad es responsable de la Plataforma y del tratamiento de datos personales."
      },
      {
        "k": "p",
        "text": "Esta Política se aplica al sitio web, las aplicaciones móviles y las funciones asociadas de ContrataCR. El tratamiento se realiza conforme a la Ley N.º 8968 de Costa Rica y su reglamento."
      }
    ]
  },
  {
    "id": "datos",
    "h": "2. Datos que tratamos",
    "body": [
      {
        "k": "sub",
        "text": "2.1 Cuenta e identidad"
      },
      {
        "k": "ul",
        "items": [
          "Nombre, correo electrónico, teléfono y datos básicos compartidos por proveedores de inicio de sesión, como Google y Apple.",
          "Credenciales de acceso administradas de forma segura por nuestro proveedor de autenticación. ContrataCR no conserva su contraseña en texto legible.",
          "Número de identificación (cédula nacional, jurídica, DIMEX, NITE o pasaporte) cuando usted lo aporta. Al ingresar una identificación costarricense, solicita cotejar su número, tipo y nombre o razón social con la API pública de Hacienda. Guardamos esos datos y el resultado mínimo; no usamos ni publicamos deudas, actividades o situación tributaria. La consulta no confirma edad, biometría, quién usa la cuenta ni representación empresarial. Si no hay resultados puede solicitar revisión manual; un fallo temporal se reintenta sin considerarlo rechazo. Para revisión manual solicitamos foto con su identificación y, para empresas, personería o autorización vigente. Los documentos se revisan por una persona, sin reconocimiento facial automatizado; son privados y se conservan solo mientras sean necesarios para la revisión, seguridad o atención de reclamos. La identificación no aparece en el perfil público. Puede ejercer los derechos de acceso, rectificación y supresión conforme se describe en esta política."
        ]
      },
      {
        "k": "sub",
        "text": "2.2 Actividad como Cliente"
      },
      {
        "k": "ul",
        "items": [
          "Solicitudes, cotizaciones, reseñas y favoritos.",
          "Los datos que aporta al pedir una cotización: nombre, teléfono, correo y, si lo indica, número de identificación.",
          "El teléfono de una solicitud no se muestra en el tablero público: solo lo recibe el profesional cuya propuesta usted elija. En solicitudes publicadas antes de que existieran las propuestas, los profesionales registrados que utilicen sus opciones de contacto pueden obtenerlo para coordinar. No lo incluya en la descripción pública.",
          "Las respuestas y fotos que agrega a una solicitud. Las fotos las ven usted y los profesionales con cuenta.",
          "Si se postula a un empleo: el currículum, la carta, las respuestas y la nota que envíe. Los recibe quien publicó la vacante. Al retirar la postulación, esa persona deja de tener acceso desde ContrataCR; esto no elimina las copias que ya haya descargado.",
          "Si escribe una reseña sin iniciar sesión: su nombre y su correo, que confirmamos con un código. La reseña muestra su nombre y la inicial del apellido, nunca el correo.",
          "Información incluida por usted en descripciones, notas, reportes y conversaciones.",
          "Zona, ubicación o punto geográfico cuando lo proporciona o autoriza."
        ]
      },
      {
        "k": "sub",
        "text": "2.3 Perfil profesional"
      },
      {
        "k": "ul",
        "items": [
          "Nombre o nombre comercial, servicios, descripción, teléfonos, correo de contacto y enlaces profesionales.",
          "Provincia, cantón, lugares de trabajo, zonas de cobertura y, si lo agrega, un punto en el mapa.",
          "Fotografía de perfil, casos de éxito, certificaciones, idiomas, aseguradoras y disponibilidad.",
          "Importación opcional de currículum: el archivo PDF o DOCX se lee localmente en su dispositivo para sugerir información, sin enviarlo a una inteligencia artificial. Si activa \"Mostrar mi CV en el perfil\", el documento se sube a almacenamiento privado y se permite abrirlo o descargarlo desde su perfil público. Puede ocultarlo, reemplazarlo o retirarlo; esto no elimina las copias que otras personas hayan descargado. Solo se guardan y publican los estudios, experiencia y habilidades que usted revise, confirme y guarde en el perfil. Puede editarlos o quitarlos desde Formación.",
          "Solicitudes, reseñas, casos de éxito y demás actividad relacionada con su perfil.",
          "Si reclama la página de un negocio: los datos y las pruebas que aporte, como la cédula jurídica (que cotejamos con Hacienda), un código enviado al correo del negocio o documentos. Los documentos son privados y los revisa una persona de nuestro equipo.",
          "Si su negocio aparece en el directorio sin que usted lo haya registrado: nombre, categoría, ubicación, teléfono, horario, sitio web, redes y fotos que el negocio o una fuente pública ya habían publicado, como OpenStreetMap, su sitio web o sus perfiles públicos en Google Maps, Facebook o Instagram. Puede reclamar la página, corregirla o pedir que la retiremos.",
          "Si usted publicó su teléfono para ofrecer sus servicios, por ejemplo en una publicación o un comentario público: podemos guardar ese número, el servicio que ofrece y dónde lo publicó, para invitarle a la Plataforma. Si no desea que le escribamos, responda al mensaje o escriba a **soporte@contratacr.com**: no le escribiremos más y borraremos el número."
        ]
      },
      {
        "k": "sub",
        "text": "2.4 Mensajes, soporte y archivos"
      },
      {
        "k": "ul",
        "items": [
          "Mensajes enviados dentro de ContrataCR y datos necesarios para identificar a los participantes y el contexto de la conversación.",
          "El estado de cada mensaje (enviado, recibido o visto), si fue editado o eliminado, y su preferencia de confirmaciones de lectura, que puede desactivar en Privacidad.",
          "Imágenes y documentos PDF que usted adjunte en mensajes o solicitudes de soporte.",
          "Notas de voz que usted grabe y envíe en un chat. Se guardan de forma privada: solo las dos personas de esa conversación pueden escucharlas, no tienen enlace público y el audio se borra cuando usted elimina la nota para todos. El dictado graba su voz solo mientras usted lo tiene encendido y la convierte en texto con Cloudflare, nuestro proveedor de servicios en la nube. ContrataCR no guarda ese audio: solo recibe el texto que usted decida enviar.",
          "Consultas, tickets, reportes y comunicaciones con soporte."
        ]
      },
      {
        "k": "sub",
        "text": "2.5 Asistente de inteligencia artificial"
      },
      {
        "k": "p",
        "text": "Tratamos las consultas que envía al asistente para responderle. La conversación se guarda solo en su navegador mientras la pestaña esté abierta y se borra al cerrar la sesión; no la guardamos en su cuenta. Si usa la IA para su currículum, su carta o una cotización, tratamos el texto que escribe y los datos de su experiencia, estudios y habilidades que hagan falta para el borrador, sin sus campos de nombre ni de contacto, y el anuncio de empleo que pegue. El resultado se guarda solo si usted lo guarda. No incluya números de identificación, contraseñas, datos de tarjetas, datos de salud ni otros datos sensibles."
      },
      {
        "k": "sub",
        "text": "2.6 Dispositivo, uso y analítica"
      },
      {
        "k": "ul",
        "items": [
          "Dirección IP, tipo de dispositivo y navegador, sistema operativo, idioma, versión de la aplicación, identificadores técnicos y registros de seguridad.",
          "Interacciones con perfiles, servicios, botones de contacto, favoritos, solicitudes y funciones de la Plataforma.",
          "Lo que escribe en el buscador junto con la zona y el orden elegidos, para entender qué se busca y qué no encuentra respuesta.",
          "Token de notificaciones push, plataforma, identificador del dispositivo y estado del permiso cuando activa notificaciones.",
          "Cookies y tecnologías similares necesarias para sesión, idioma, seguridad y funcionamiento; además de medición publicitaria cuando corresponda."
        ]
      },
      {
        "k": "p",
        "text": "**Datos obligatorios y opcionales:** los campos obligatorios se identifican en cada formulario; sin los datos mínimos de cuenta, contacto o identificación exigidos para una función no podremos completarla. Ubicación precisa, publicidad y asistente de IA son opcionales: rechazarlos no impide utilizar las demás funciones disponibles. No solicitamos imágenes de trabajos para verificar identidad ni reconocimiento facial automatizado."
      }
    ]
  },
  {
    "id": "finalidades",
    "h": "3. Para qué usamos los datos",
    "body": [
      {
        "k": "ul",
        "items": [
          "Crear, autenticar y administrar su cuenta.",
          "Publicar perfiles profesionales y conectar Clientes con Profesionales.",
          "Promocionar la Plataforma y los negocios o perfiles publicados, usando en redes sociales y otros medios lo que usted hizo público (nombre, logotipo, fotos, promociones y vacantes), según la sección 10 de los Términos. Puede pedir que no se use escribiendo a soporte@contratacr.com.",
          "Gestionar búsquedas, solicitudes, cotizaciones, mensajes, archivos, reseñas y soporte.",
          "Mostrar al personal administrador qué participante de un chat interno espera respuesta y desde cuándo, sin mostrar el contenido en ese seguimiento. El contenido solo puede consultarse por personal con permiso específico y autenticación reforzada para atender un caso abierto de soporte de un participante o un reporte abierto de un participante vinculado a esa conversación. Cada consulta registra quién accedió, cuándo, el caso y el motivo; los adjuntos no se muestran en esta herramienta. El acceso debe limitarse a lo necesario para atender el caso, no a supervisión general ni publicidad. Los registros de auditoría de consultas y acciones administrativas se conservan hasta 365 días, salvo casos abiertos o resueltos recientemente que requieran conservarlos. Puede solicitar revisión de una decisión desde Soporte.",
          "Personalizar resultados según servicio, zona y preferencias indicadas.",
          "Enviar correos y notificaciones relacionados con su cuenta o actividad.",
          "Enviar campañas y novedades promocionales cuando exista la autorización aplicable. Puede solicitar la baja mediante el enlace del correo o respondiendo; esto no cancela los mensajes necesarios para acceso, seguridad o atención de su cuenta.",
          "Operar el asistente de IA y las herramientas de currículum, carta y cotización.",
          "Mantener el directorio de negocios, atender reclamos de páginas y entregar postulaciones a quien publicó la vacante.",
          "Medir el uso, mejorar el producto y evaluar campañas de adquisición. El panel interno registra pantallas, búsquedas y sus filtros, navegación, intentos de envío y errores de formularios, y acciones relevantes de cuentas y visitantes sin sesión. Los recorridos detallados nuevos se conservan hasta 90 días; no grabamos pulsaciones, campos privados, contraseñas ni el contenido de conversaciones para analítica.",
          "Prevenir fraude, abuso, suplantación y fallos de seguridad.",
          "Cumplir obligaciones legales y atender requerimientos de autoridades competentes."
        ]
      },
      {
        "k": "note",
        "text": "**No vendemos sus datos personales.** Tampoco permitimos que terceros utilicen el contenido privado de sus conversaciones para enviarle publicidad."
      },
      {
        "k": "p",
        "text": "La aceptación de los Términos no equivale a autorizar todos los tratamientos. Pedimos permisos separados para usos opcionales cuando corresponde; puede retirar su autorización para usos futuros sin afectar la licitud de lo ya realizado ni impedir el tratamiento necesario o exigido por ley."
      }
    ]
  },
  {
    "id": "publicos",
    "h": "4. Información pública",
    "body": [
      {
        "k": "p",
        "text": "Los perfiles profesionales publicados pueden ser visibles sin iniciar sesión, compartirse mediante enlaces y aparecer en motores de búsqueda. Esto puede incluir nombre o nombre comercial, fotografía, servicios, zona general, descripción, casos de éxito, disponibilidad pública, reseñas e insignias."
      },
      {
        "k": "p",
        "text": "No mostramos públicamente contraseñas, tokens, el número completo de identificación, conversaciones privadas ni documentos privados. Usted debe evitar publicar en campos públicos información que no desea difundir."
      },
      {
        "k": "p",
        "text": "Las solicitudes, promociones, empleos y reseñas publicadas también pueden difundirse por enlaces y aparecer en buscadores. Terceros pueden conservar capturas, mensajes compartidos o copias en caché. Retirar contenido de ContrataCR no elimina automáticamente esas copias; puede solicitar apoyo para gestionar su retiro cuando proceda."
      }
    ]
  },
  {
    "id": "proveedores",
    "h": "5. Proveedores y transferencias",
    "body": [
      {
        "k": "p",
        "text": "Utilizamos proveedores tecnológicos para operar la Plataforma. Según la función utilizada, pueden intervenir:"
      },
      {
        "k": "ul",
        "items": [
          "**Supabase:** autenticación, base de datos y almacenamiento privado.",
          "**Cloudflare:** alojamiento y entrega de la aplicación web.",
          "**Cloudinary:** procesamiento y alojamiento de imágenes y determinados archivos.",
          "**Cloudflare R2:** almacenamiento de archivos y contenido multimedia.",
          "**Firebase:** entrega de notificaciones push.",
          "**Cloudflare Workers AI:** modelos de inteligencia artificial que corren dentro de nuestra cuenta de Cloudflare. Procesan el texto que usted escribe al asistente para entender lo que pide y responderle, y el que usa para crear un currículum, una carta o una cotización con IA; también convierten en voz una respuesta del asistente cuando usted toca escucharla, y ese audio no se guarda; no intervienen terceros ni se usan para entrenar modelos. No reciben datos privados de otras personas.",
          "El asistente no utiliza OpenAI como proveedor de respaldo.",
          "**BigDataCloud:** si toca la opción de usar su ubicación, recibe las coordenadas para indicar en qué cantón o provincia está.",
          "**OpenFreeMap:** sirve los mapas; recibe datos técnicos de la conexión, como la dirección IP.",
          "**Google y Apple:** inicio de sesión con su cuenta. Google también interviene al buscar una dirección y al traducir reseñas o nombres de servicios.",
          "**Meta:** medición limitada de campañas mediante Conversions API y envío de avisos por WhatsApp. Para enviarle un aviso por WhatsApp, Meta recibe su número de teléfono y el texto del aviso, que nunca incluye el contenido de sus conversaciones.",
          "**Brevo:** envío de los correos de la Plataforma y medición de si un correo se entregó, se abrió o si usted tocó un enlace.",
          "Otros servicios necesarios para comunicaciones, seguridad y soporte.",
          "**Zoho Mail:** recepción y gestión del correo de soporte del dominio; recibe el contenido y los datos de contacto incluidos en sus comunicaciones."
        ]
      },
      {
        "k": "p",
        "text": "Algunos proveedores pueden procesar datos fuera de Costa Rica. Procuramos trabajar con proveedores que ofrecen medidas contractuales, técnicas y organizativas apropiadas. También podemos comunicar información a autoridades cuando exista una obligación legal."
      },
      {
        "k": "p",
        "text": "Los proveedores que procesan información por cuenta de ContrataCR deben utilizarla para los servicios encargados, bajo las garantías y condiciones aplicables. Algunos operan fuera de Costa Rica; evaluamos finalidad, acceso y medidas contractuales y de seguridad. La entrega a un proveedor tecnológico no equivale necesariamente a una transferencia a otro responsable. Si una comunicación a un responsable independiente requiere consentimiento u otra habilitación legal, se debe obtener antes de realizarla."
      }
    ]
  },
  {
    "id": "cookies",
    "h": "6. Cookies, analítica y publicidad",
    "body": [
      {
        "k": "p",
        "text": "Usamos cookies y almacenamiento necesarios para sesión, idioma, seguridad y guardar sus preferencias. Además, en la web usamos cookies y píxeles para estadísticas de uso y para la medición publicitaria con Meta. El aviso se lo informa: al navegar por el sitio, al pulsar \"Continuar\" o al cerrar el aviso con la X, usted acepta ambos fines. Puede cambiar o retirar esa elección en cualquier momento desde \"Configurar cookies y privacidad\"."
      },
      {
        "k": "p",
        "text": "En web utilizamos medición limitada con Meta para evaluar visitas y conversiones de nuestras campañas. El servidor envía únicamente el tipo de evento, fecha, un identificador del evento, identificadores publicitarios del navegador o del clic y datos técnicos del navegador. No envía nombres, correo, teléfono, cédula, identificadores de cuenta, ubicación precisa, búsquedas escritas, conversaciones, documentos ni URLs con datos del usuario. Estos identificadores publicitarios no son datos anónimos. No cargamos Meta Pixel. Las versiones móviles compatibles usan eventos explícitos del SDK de Meta en Android, sin identificador publicitario de Android ni captura automática de campos o pantallas; el SDK procesa un identificador seudónimo de instalación y datos técnicos del dispositivo. En iOS usamos la atribución agregada de Apple, sin enviar eventos individuales a Meta ni solicitar el identificador publicitario. Las versiones anteriores pueden no disponer de estas funciones."
      },
      {
        "k": "p",
        "text": "En la web, el aviso tiene un botón \"Continuar\" y una X para cerrarlo. Pulsar \"Continuar\" o pasar a otra página del sitio equivale a aceptar las estadísticas de uso y la medición publicitaria. Cerrar el aviso con la X, en la web o en la app, equivale a pulsar \"Continuar\". Una negativa que usted haya guardado antes no se cambia por navegar ni por pulsar \"Continuar\". En la app móvil el aviso solo acepta si usted pulsa \"Continuar\" o la X. Puede cambiar o retirar su elección desde \"Configurar cookies y privacidad\" en el pie del sitio o en esta política, donde puede elegir cada fin por separado o dejar solo las necesarias. La elección se guarda en este navegador o app durante un máximo de 180 días. Retirar publicidad detiene nuevos envíos y solicita cancelar conversiones pendientes. Sin conexión se reintenta al reconectar. No se pueden recuperar envíos ya en curso ni borrar automáticamente datos recibidos por Meta. Estos permisos son independientes de términos, correos promocionales y permisos del sistema operativo."
      },
      {
        "k": "p",
        "text": "La medición interna de cuentas y visitantes es seudónima cuando permite relacionar acciones: no equivale a estadísticas anónimas. Las búsquedas y zonas elegidas permanecen en la analítica interna y no se envían a Meta. Excluimos los administradores identificados y conservamos una marca de exclusión en su navegador al cerrar sesión; no podemos reconocerlos sin sesión en un navegador nuevo, privado o con almacenamiento borrado."
      },
      {
        "k": "p",
        "text": "También contamos cuántas personas usan la Plataforma en el momento. Para no contar dos veces a la misma persona usamos un código temporal, calculado con la dirección IP y el navegador, que se mantiene solo en memoria hasta 30 minutos. No usa cookies ni datos de su cuenta, y solo se muestra el total. Este conteo se hace aunque usted no acepte las estadísticas de uso."
      },
      {
        "k": "p",
        "text": "Cuando alguien llega por un enlace de campaña o anuncio, sumamos una llegada al total del día de ese enlace (origen, campaña y anuncio). Es un conteo anónimo: no guarda dirección IP, cookies, identificadores ni datos del navegador, y se hace aunque usted no acepte las estadísticas de uso."
      },
      {
        "k": "p",
        "text": "Los correos pueden medir entrega, apertura y uso de enlaces mediante el proveedor de envío. La apertura puede ser aproximada por protecciones del cliente de correo. Puede solicitar la baja de campañas. Ubicación y notificaciones se administran también desde el sistema operativo; bloquear tecnologías necesarias puede afectar funciones concretas."
      }
    ]
  },
  {
    "id": "conservacion",
    "h": "7. Conservación y eliminación",
    "body": [
      {
        "k": "ul",
        "items": [
          "Los datos de cuenta y perfil se conservan mientras la cuenta permanezca activa.",
          "Solicitudes, postulaciones, mensajes, archivos, reseñas y reportes no tienen un plazo de borrado automático: se conservan mientras sean necesarios para prestar el servicio, mantener la seguridad, resolver disputas o cumplir obligaciones.",
          "Los tokens push se desactivan cuando dejan de ser válidos y se eliminan cuando ya no son necesarios.",
          "Los registros técnicos y analíticos se conservan mientras sean necesarios para seguridad, diagnóstico, medición o reclamos. No todos tienen un plazo de borrado automático; puede pedir la eliminación de los que estén asociados a usted.",
          "Las copias de respaldo pueden tardar un período adicional razonable en desaparecer."
        ]
      },
      {
        "k": "p",
        "text": "Cuando solicite eliminar su cuenta o datos personales específicos, eliminaremos o anonimizaremos la información aplicable, salvo la información que debamos conservar temporalmente por seguridad, prevención de fraude, atención de reclamos u obligación legal. También solicitaremos la eliminación aplicable a nuestros proveedores."
      },
      {
        "k": "p",
        "text": "**Documentos de verificación:** son privados y su finalidad es la revisión y, cuando sea necesario, atender un reclamo o investigar fraude. La conservación no es indefinida ni se justifica solo porque la cuenta siga activa. Puede pedir su supresión; evaluaremos si existe una necesidad u obligación concreta de conservarlos y le explicaremos la decisión. No deben reutilizarse para publicidad ni enviarse al asistente de IA."
      },
      {
        "k": "p",
        "text": "**Postulaciones a empleos:** al retirar una postulación borramos el currículum y la carta que envió con ella; las respuestas y la nota se conservan. Al eliminar su cuenta se borran sus postulaciones y los archivos que subió. Si quien publicó elimina el empleo, el archivo que usted subió puede quedar en almacenamiento privado hasta que elimine su cuenta o nos pida borrarlo."
      },
      {
        "k": "p",
        "text": "**Reclamos de páginas de negocios:** los documentos y el registro del reclamo se conservan en privado mientras sean necesarios para revisar el reclamo, demostrar quién administra la página o atender una disputa. No se borran automáticamente, tampoco al eliminar su cuenta. Puede pedir que los borremos escribiendo a **soporte@contratacr.com**."
      },
      {
        "k": "p",
        "text": "**Reseñas, preguntas y respuestas en páginas de negocios del directorio:** pueden seguir publicadas con el nombre que mostraban después de eliminar su cuenta. Puede pedir que las retiremos escribiendo a **soporte@contratacr.com**."
      },
      {
        "k": "p",
        "text": "Las solicitudes de eliminación alcanzan los sistemas y proveedores aplicables, con reintentos si un servicio está temporalmente indisponible. Podemos conservar un registro mínimo de una solicitud, consentimiento, baja de correos u obligación pendiente cuando sea necesario para demostrar su atención o evitar nuevos envíos. Toda excepción debe limitarse a su finalidad y plazo; no prometemos borrar de inmediato respaldos o copias controladas por terceros."
      }
    ]
  },
  {
    "id": "derechos",
    "h": "8. Sus derechos y solicitudes",
    "body": [
      {
        "k": "p",
        "text": "Conforme a la Ley N.º 8968, puede solicitar acceso, rectificación, actualización, supresión o eliminación de sus datos y oponerse a determinados tratamientos cuando proceda."
      },
      {
        "k": "p",
        "text": "Puede actualizar varios datos desde su cuenta. Para otras solicitudes escriba a **soporte@contratacr.com**, indicando el derecho y los datos afectados. Pediremos solo la información razonable para confirmar su identidad. Resolveremos las solicitudes de derechos dentro de **cinco días hábiles** desde su recepción, conforme a la Ley N.º 8968; si alguna medida técnica requiere seguimiento, informaremos su estado y fundamento sin sustituir ese plazo por uno genérico."
      },
      {
        "k": "p",
        "text": "Puede eliminar su cuenta usted directamente desde Cuenta y seguridad. La eliminación de la cuenta o de datos personales específicos también puede solicitarse mediante la página pública de eliminación de cuenta o datos."
      },
      {
        "k": "p",
        "text": "El trámite es gratuito. Puede retirar permisos opcionales y solicitar revisión de una decisión de verificación o moderación. Si considera vulnerados sus derechos, puede acudir a la **Agencia de Protección de Datos de los Habitantes (PRODHAB)** por sus canales oficiales; no exigimos renunciar a ese derecho ni resolver previamente una disputa privada."
      }
    ]
  },
  {
    "id": "seguridad",
    "h": "9. Seguridad e incidentes",
    "body": [
      {
        "k": "p",
        "text": "Aplicamos controles de acceso, cifrado en tránsito, restricciones sobre datos sensibles, validación de archivos y otras medidas razonables. Ningún sistema es completamente infalible. Si detectamos un incidente que requiera comunicación, actuaremos conforme a la legislación aplicable."
      },
      {
        "k": "p",
        "text": "Usted debe proteger sus credenciales, mantener actualizado su dispositivo y notificarnos si sospecha un acceso no autorizado."
      },
      {
        "k": "p",
        "text": "Ante una vulneración de seguridad que requiera aviso conforme a la normativa costarricense, comunicaremos a las personas afectadas la información exigida dentro del plazo de **cinco días hábiles** aplicable. Evaluaremos el alcance, contendremos el incidente y daremos seguimiento a las medidas necesarias. Esta obligación es distinta del objetivo de primera revisión de reportes de abuso."
      }
    ]
  },
  {
    "id": "decisiones",
    "h": "10. IA y decisiones automatizadas",
    "body": [
      {
        "k": "p",
        "text": "El asistente puede interpretar necesidades y sugerir servicios o enlaces, pero puede equivocarse. Sus respuestas son informativas y no sustituyen asesoría profesional, médica, legal, financiera o de seguridad."
      },
      {
        "k": "p",
        "text": "ContrataCR no utiliza el asistente para tomar decisiones con efectos legales sobre usted. Las acciones de moderación o verificación pueden apoyarse en señales automáticas, pero procuramos que exista revisión cuando una decisión relevante lo amerite."
      },
      {
        "k": "p",
        "text": "El asistente prioriza respuestas preparadas y el catálogo. Cuando no alcanzan, Cloudflare Workers AI procesa el texto tal como usted lo escribió (y, si hace falta, lo último que dijo en esa conversación) para entender qué necesita. No se aplica un filtro que quite datos personales, por eso le pedimos no incluirlos. Cuando su pregunta se resuelve con la ayuda guiada sobre ContrataCR, a la IA solo pueden enviarse temas generales de ayuda, no lo que usted escribió. No enviamos al asistente sus documentos ni sus conversaciones privadas. Nada se guarda ni se publica sin que usted lo confirme. No guardamos el texto de sus mensajes en los registros del asistente. No usamos OpenAI como proveedor de este asistente."
      }
    ]
  },
  {
    "id": "menores",
    "h": "11. Menores de edad",
    "body": [
      {
        "k": "p",
        "text": "ContrataCR está dirigido a personas de 18 años o más. No recolectamos intencionalmente datos de menores. Si considera que un menor creó una cuenta, contáctenos para revisarla."
      }
    ]
  },
  {
    "id": "cambios",
    "h": "12. Cambios y contacto",
    "body": [
      {
        "k": "p",
        "text": "Podemos cambiar esta Política en cualquier momento. La versión vigente es la publicada en esta página, con su fecha."
      },
      {
        "k": "p",
        "text": "Consultas y solicitudes: **soporte@contratacr.com**."
      },
      {
        "k": "p",
        "text": "Cuando la ley exija un consentimiento para una finalidad nueva, se pedirá. Si en el futuro cambia el responsable, informaremos su identidad, contacto y efectos del cambio; gestionaremos las autorizaciones y obligaciones que correspondan, sin eliminar derechos ni responsabilidades anteriores."
      }
    ]
  }
];

const EN_SECTIONS: LegalSection[] = [
  {
    "id": "controller",
    "h": "1. Controller and scope",
    "body": [
      {
        "k": "p",
        "text": "The Platform is operated by **3-102-371809 SOCIEDAD DE RESPONSABILIDAD LIMITADA**, a Costa Rican limited liability company commercially known as **ContrataCR**, corporate identification number **3-102-371809**, registered in the National Registry of Costa Rica on December 16, 2026, domiciled in **Mercedes, Atenas, Alajuela, Costa Rica**. Contact: **soporte@contratacr.com**. This company is responsible for the Platform and for personal data processing."
      },
      {
        "k": "p",
        "text": "This Policy applies to ContrataCR's website, mobile applications, and related features. Processing is governed by Costa Rican Law No. 8968 and its regulations."
      }
    ]
  },
  {
    "id": "data",
    "h": "2. Data we process",
    "body": [
      {
        "k": "sub",
        "text": "2.1 Account and identity"
      },
      {
        "k": "ul",
        "items": [
          "Name, email, phone number, and basic data shared by sign-in providers such as Google and Apple.",
          "Credentials securely managed by our authentication provider. ContrataCR does not keep your password in readable text.",
          "Identification number (national, corporate, DIMEX, NITE or passport) when you provide it. Entering a Costa Rican ID requests a check of its number, type and name or company name through Hacienda’s public API. We keep those details and the minimal outcome; we do not use or publish tax debts, activities or tax status. The lookup does not establish age, biometrics, who uses the account or company representation. If no result is found, you can request manual review; temporary outages are retried without treating them as rejection. Manual review requires a photo with your ID and, for companies, current representation or authorization documents. A person reviews these privately, without automated facial recognition. They are retained only as needed for review, security or complaints. IDs are not displayed on public profiles. You may exercise access, correction and deletion rights as described in this policy."
        ]
      },
      {
        "k": "sub",
        "text": "2.2 Client and Professional activity"
      },
      {
        "k": "ul",
        "items": [
          "Requests, posts, quotes, reviews, favorites, and related activity.",
          "A request phone number is not shown on the public board: only the professional whose proposal you choose receives it. In requests posted before proposals existed, registered professionals using its contact options can obtain it to coordinate. Do not put it in the public description.",
          "The answers and photos you add to a request. The photos are visible to you and to professionals with an account.",
          "If you apply for a job: the resume, cover letter, answers and note you send. Whoever posted the vacancy receives them. When you withdraw the application, that person no longer has access from ContrataCR; this does not delete copies already downloaded.",
          "If you write a review without signing in: your name and email, which we confirm with a code. The review shows your first name and the initial of your last name, never the email.",
          "Professional profile data, services, location, work areas, success stories, availability, and contact details.",
          "Optional CV import: the PDF or DOCX is read locally on your device to suggest information, without sending it to an AI provider. If you enable \"Show my CV on my profile\", the document is uploaded to private storage and visitors can open or download it from your public profile. You can hide, replace or remove it; this does not delete copies that others have downloaded. Only education, work experience and skills that you review, confirm and save are stored and published on your profile. You can edit or remove them in Education.",
          "Content you include in descriptions, notes, reports, and conversations.",
          "If you claim a business page: the details and proof you provide, such as the corporate ID (which we compare with Hacienda), a code sent to the business email or documents. The documents are private and reviewed by a person on our team.",
          "If your business appears in the directory without you having registered it: name, category, location, phone, opening hours, website, social profiles and photos already published by the business or a public source, such as OpenStreetMap, its website or its public profiles on Google Maps, Facebook or Instagram. You can claim the page, correct it or ask us to remove it.",
          "If you published your phone number to offer your services, for example in a public post or comment: we may keep that number, the service you offer and where you published it, to invite you to the Platform. If you do not want us to write to you, reply to the message or write to **soporte@contratacr.com**: we will not write again and will delete the number."
        ]
      },
      {
        "k": "sub",
        "text": "2.3 Messages, files, support, and AI"
      },
      {
        "k": "ul",
        "items": [
          "Private messages and the data needed to identify participants and conversation context.",
          "Each message's status (sent, delivered, or seen), whether it was edited or deleted, and your read-receipt preference, which you can turn off in Privacy.",
          "Images and PDF documents attached to messages or support requests.",
          "Voice notes you record and send in a chat. They are stored privately: only the two people in that conversation can listen to them, they have no public link, and the audio is erased when you delete the note for everyone. Dictation records your voice only while you have it on and turns it into text with Cloudflare, our cloud services provider. ContrataCR does not store that audio: it only receives the text you choose to send.",
          "AI assistant prompts, to answer you. The conversation is kept only in your browser while the tab is open and is erased when you sign out; we do not save it in your account. If you use AI for your resume, cover letter or a quote, we process the text you write and the details of your experience, education and skills needed for the draft, without your name or contact fields, and the job ad you paste. The result is saved only if you save it. Do not include ID numbers, passwords, card details, health data or other sensitive data."
        ]
      },
      {
        "k": "sub",
        "text": "2.4 Device, location, and usage"
      },
      {
        "k": "ul",
        "items": [
          "IP address, device and browser type, operating system, language, app version, technical identifiers, and security logs.",
          "Location when you provide it or grant permission.",
          "Push token, platform, device identifier, and permission status when notifications are enabled.",
          "Interactions, cookies, local storage, analytics, and campaign measurement data."
        ]
      },
      {
        "k": "p",
        "text": "**Required and optional data:** required fields are marked in each form; a feature cannot be completed without its minimum account, contact or identification data. Precise location, advertising and the AI assistant are optional: declining them does not prevent use of other available features. Identity checks do not require work images or automated facial recognition."
      }
    ]
  },
  {
    "id": "purposes",
    "h": "3. Why we use data",
    "body": [
      {
        "k": "ul",
        "items": [
          "Create and secure accounts.",
          "Send necessary account and activity communications. Promotional campaigns require the applicable authorization and can be stopped through the included link or by replying; necessary access, security and account support messages remain separate.",
          "Publish professional profiles and connect Clients with Professionals.",
          "Promote the Platform and published businesses or profiles, using on social media and other channels what you made public (name, logo, photos, promotions and job openings), under section 10 of the Terms. You may ask us not to use it by writing to soporte@contratacr.com.",
          "Operate search, requests, quotes, messages, files, reviews, support, AI, and notifications.",
          "Maintain the business directory, handle page claims and deliver job applications to whoever posted the vacancy.",
          "Show administrators which internal-chat participant is awaiting a reply and since when, without exposing message content in this overview. Content may only be consulted by specifically authorized staff using reinforced authentication to handle an open support case from a participant or an open participant report linked to that conversation. Each consultation records who accessed it, when, the case and the reason; attachments are excluded from this tool. Access must be limited to what is needed for the case, not general monitoring or advertising. Access and administrative-action audit records are retained for up to 365 days, except open or recently resolved cases requiring preservation. You can request review of a decision through Support.",
          "Personalize results, measure product use, improve the service, and assess acquisition campaigns. Internal analytics includes screens, searches and filters, navigation, form attempts and errors, and relevant account and guest actions. New detailed journeys are retained for up to 90 days; analytics does not record keystrokes, private fields, passwords or conversation content.",
          "Prevent fraud, abuse, impersonation, and security incidents.",
          "Comply with legal obligations and lawful authority requests."
        ]
      },
      {
        "k": "note",
        "text": "**We do not sell personal data.** We do not allow third parties to use private conversation content to send advertising."
      },
      {
        "k": "p",
        "text": "Accepting the Terms is not blanket permission for all processing. Separate permissions are requested for optional uses where applicable; withdrawal affects future authorized uses without invalidating prior lawful processing or preventing necessary or legally required processing."
      }
    ]
  },
  {
    "id": "public",
    "h": "4. Public information",
    "body": [
      {
        "k": "p",
        "text": "Published Professional profiles may be visible without signing in, shared through links, and indexed by search engines. Public information may include name or business name, photo, services, general area, description, success stories, public availability, reviews, and badges."
      },
      {
        "k": "p",
        "text": "Passwords, tokens, full identification numbers, private conversations, and private documents are not displayed publicly."
      },
      {
        "k": "p",
        "text": "Published requests, promotions, jobs and reviews may also be shared through links and appear in search engines. Third parties may retain screenshots, shared messages or cached copies. Removal from ContrataCR does not automatically erase those copies; you may request help seeking removal where appropriate."
      }
    ]
  },
  {
    "id": "providers",
    "h": "5. Providers and transfers",
    "body": [
      {
        "k": "p",
        "text": "Depending on the feature, we use providers including **Supabase** (authentication, database, private storage), **Cloudflare** (hosting, and R2 for media and files), **Cloudinary** (image processing and hosting), **Firebase** (push notifications), **Cloudflare Workers AI** (AI models running inside our Cloudflare account that process the text you write to the assistant in order to answer you, and the text you use to create a resume, cover letter or quote with AI, and that turn an assistant answer into speech when you tap to listen to it, without storing that audio; no third party is involved and it is not used to train models), **Zoho Mail** (receiving and managing domain support emails and their content and contact data), **Brevo** (sending our emails and measuring whether an email was delivered, opened, or a link was tapped), **Google** and **Apple** (sign-in), **Google** also for looking up an address and translating reviews or service names, **BigDataCloud** (if you tap the option to use your location, it receives the coordinates to tell which canton or province you are in), **OpenFreeMap** (serves the maps and receives technical connection data such as the IP address), and **Meta** (limited campaign measurement through Conversions API, and delivery of WhatsApp notices — Meta receives your phone number and the notice text, never your conversation content)."
      },
      {
        "k": "p",
        "text": "Some providers may process data outside Costa Rica. We seek providers with appropriate contractual, technical, and organizational safeguards. We may also disclose information when legally required."
      },
      {
        "k": "p",
        "text": "Providers processing data on ContrataCR’s behalf must use it for the commissioned services under applicable safeguards and terms. Some operate outside Costa Rica; purpose, access, contractual and security measures must be assessed. Delivery to a technology provider is not necessarily a transfer to an independent controller. Consent or another legal basis must be obtained before any independent-controller disclosure that requires it."
      }
    ]
  },
  {
    "id": "cookies",
    "h": "6. Cookies, analytics, and advertising",
    "body": [
      {
        "k": "p",
        "text": "Necessary cookies and storage support sessions, language, security and saving your choices. On the web we also use cookies and pixels for usage statistics and for advertising measurement with Meta. The notice tells you so: by browsing the site, pressing \"Continue\" or closing the notice with the X, you accept both purposes. You can change or withdraw that choice at any time from \"Cookies and privacy settings\"."
      },
      {
        "k": "p",
        "text": "On the web, limited Meta measurement assesses campaign visits and conversions. The server sends only event type, date, event ID, browser or click advertising identifiers and technical browser data. It does not send names, email, phone, government IDs, account identifiers, precise location, typed searches, conversations, documents or URLs containing user data. Advertising identifiers are not anonymous data. We do not load Meta Pixel. Compatible mobile versions use explicit Meta SDK events on Android, without the Android advertising ID or automatic field or screen capture; the SDK processes a pseudonymous installation identifier and technical device data. iOS uses Apple’s aggregated attribution without sending individual events to Meta or requesting the advertising identifier. Older versions may not support these features."
      },
      {
        "k": "p",
        "text": "On the web, the notice has a \"Continue\" button and an X to close it. Pressing \"Continue\" or moving to another page of the site counts as accepting usage statistics and advertising measurement. Closing the notice with the X, on the web or in the app, is the same as pressing \"Continue\". A refusal you saved earlier is not changed by browsing or pressing \"Continue\". In the mobile app the notice only accepts if you press \"Continue\" or the X. You can change or withdraw your choice from \"Cookies and privacy settings\" in the site footer or this policy, where you can choose each purpose separately or keep only the necessary ones. Choices last up to 180 days in this browser or app. Withdrawing advertising stops new deliveries and requests cancellation of pending conversions. Offline requests retry on reconnection. In-flight deliveries cannot be recalled and data received by Meta is not automatically erased. These permissions are separate from terms, marketing emails and operating-system permissions."
      },
      {
        "k": "p",
        "text": "Internal account and guest activity is pseudonymous when actions can be linked; it is not anonymous statistics. Searches and selected areas remain in internal analytics and are not sent to Meta. Identified administrators are excluded, and a browser exclusion marker survives sign-out; we cannot identify a signed-out administrator in a new or private browser or after storage is cleared."
      },
      {
        "k": "p",
        "text": "We also count how many people are using the Platform at the moment. To avoid counting the same person twice we use a temporary code, computed from the IP address and the browser, that is kept only in memory for up to 30 minutes. It uses no cookies and no account data, and only the total is shown. This count is made even if you do not accept usage statistics."
      },
      {
        "k": "p",
        "text": "When someone arrives through a campaign or ad link, we add one arrival to that link's total for the day (source, campaign and ad). It is an anonymous count: it saves no IP address, cookies, identifiers or browser data, and it is made even if you do not accept usage statistics."
      },
      {
        "k": "p",
        "text": "Email providers may measure delivery, opens and link use. Open counts can be approximate because of mail-client privacy protections. You may unsubscribe from campaigns. Location and notifications can also be managed in the operating system; blocking necessary technologies may affect specific features."
      }
    ]
  },
  {
    "id": "retention",
    "h": "7. Retention and deletion",
    "body": [
      {
        "k": "p",
        "text": "Account and profile data is retained while the account is active. Requests, applications, messages, files, reviews and reports have no automatic deletion period: they are kept while needed to provide the service, maintain security, resolve disputes, or comply with legal duties. Technical and analytics records are kept while needed for security, diagnosis, measurement or claims. Not all of them have an automatic deletion period; you may request deletion of those associated with you. Backups may take additional reasonable time to expire."
      },
      {
        "k": "p",
        "text": "Following an account or specific personal data deletion request, we delete or anonymize the applicable information except data temporarily retained for security, fraud prevention, claims, or legal compliance. We also request applicable deletion from our providers."
      },
      {
        "k": "p",
        "text": "**Verification documents:** these are private and used for review and, when necessary, a complaint or fraud investigation. Retention is not indefinite or justified solely because an account remains active. You may request erasure; any specific need or duty to retain them will be assessed and explained. They must not be reused for advertising or sent to the AI assistant."
      },
      {
        "k": "p",
        "text": "**Job applications:** when you withdraw an application, we delete the resume and cover letter you sent with it; the answers and note are kept. When you delete your account, your applications and the files you uploaded are deleted. If whoever posted the job deletes it, the file you uploaded may remain in private storage until you delete your account or ask us to delete it."
      },
      {
        "k": "p",
        "text": "**Business page claims:** the documents and the claim record are kept private while needed to review the claim, show who manages the page or handle a dispute. They are not deleted automatically, not even when you delete your account. You can ask us to delete them by writing to **soporte@contratacr.com**."
      },
      {
        "k": "p",
        "text": "**Reviews, questions and answers on directory business pages:** they may remain published with the name they showed after you delete your account. You can ask us to remove them by writing to **soporte@contratacr.com**."
      },
      {
        "k": "p",
        "text": "Deletion requests cover applicable systems and providers, with retries for temporarily unavailable services. Minimal records of requests, consent, email opt-outs or outstanding duties may be retained where needed to demonstrate handling or prevent further mail. Exceptions must be limited by purpose and duration; immediate erasure of backups or third-party-controlled copies is not promised."
      }
    ]
  },
  {
    "id": "rights",
    "h": "8. Your rights and requests",
    "body": [
      {
        "k": "p",
        "text": "Under Costa Rican Law No. 8968, you may request access, correction, update, suppression or deletion, and object to certain processing where applicable."
      },
      {
        "k": "p",
        "text": "Update available data from your account or write to **soporte@contratacr.com**, identifying the right and affected data. We request only reasonable identity confirmation. Rights requests will be resolved within **five business days** of receipt under Law No. 8968; any technical follow-up will be explained without replacing that deadline with a generic one. You can delete your account yourself in Account & security. Account or specific-data deletion can also be requested through the public account or data deletion page."
      },
      {
        "k": "p",
        "text": "Requests are free. Optional permissions may be withdrawn and verification or moderation decisions may be challenged. If you believe your rights were infringed, you may contact Costa Rica’s **PRODHAB** through its official channels; we do not require a waiver or prior resolution of a private dispute."
      }
    ]
  },
  {
    "id": "security",
    "h": "9. Security and incidents",
    "body": [
      {
        "k": "p",
        "text": "We use access controls, encryption in transit, restrictions on sensitive data, file validation, and other reasonable safeguards. No system is infallible. We will act under applicable law if an incident requires notice."
      },
      {
        "k": "p",
        "text": "For a security breach requiring notice under Costa Rican rules, affected people will receive the required information within the applicable **five-business-day** deadline. We will assess scope, contain the incident and follow up on necessary measures. This duty is separate from the initial abuse-report review target."
      }
    ]
  },
  {
    "id": "ai",
    "h": "10. AI and automated decisions",
    "body": [
      {
        "k": "p",
        "text": "The assistant may suggest services or links but can be wrong. Its responses are informational and do not replace professional, medical, legal, financial, or safety advice. ContrataCR does not use the assistant to make decisions with legal effects about you."
      },
      {
        "k": "p",
        "text": "The assistant prioritizes prepared answers and the catalogue. When those are not enough, Cloudflare Workers AI processes the text as you wrote it (and, when needed, what you last said in that conversation) to understand what you need. No filter removes personal data, so we ask you not to include it. When your question is solved by the guided help about ContrataCR, only general help topics may be sent to the AI, not what you wrote. We do not send your documents or private conversations to the assistant. Nothing is saved or published until you confirm it. The assistant logs do not store the text of your messages. This assistant does not use OpenAI."
      }
    ]
  },
  {
    "id": "minors",
    "h": "11. Minors",
    "body": [
      {
        "k": "p",
        "text": "ContrataCR is intended for people aged 18 and over. We do not knowingly collect data from minors. Contact us if you believe a minor created an account."
      }
    ]
  },
  {
    "id": "changes",
    "h": "12. Changes and contact",
    "body": [
      {
        "k": "p",
        "text": "We may change this Policy at any time. The version in force is the one published on this page, with its date."
      },
      {
        "k": "p",
        "text": "Questions and requests: **soporte@contratacr.com**."
      },
      {
        "k": "p",
        "text": "Where the law requires consent for a new purpose, it will be requested. If the controller changes in the future, we will disclose its identity, contact details and effects, and handle applicable permissions and duties without erasing prior rights or responsibilities."
      }
    ]
  }
];

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const base = locale === "en"
    ? { title: "Privacy Policy - ContrataCR", description: "How ContrataCR processes and protects personal data." }
    : { title: "Política de Privacidad - ContrataCR", description: "Cómo ContrataCR trata y protege sus datos personales." };
  return metadatosDePantalla({ locale, ruta: "/privacidad", titulo: base.title, descripcion: base.description });
}

export default async function PrivacidadPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const en = locale === "en";
  return (
    <LegalDocument
      title={en ? "Privacy Policy" : "Política de Privacidad"}
      updated={en ? PRIVACY_DATE.en : PRIVACY_DATE.es}
      intro={en
        ? "This Policy explains what data ContrataCR processes across the website and mobile applications, why it is used, who may process it, and how you can exercise your rights."
        : "Esta Política explica qué datos trata ContrataCR en el sitio web y las aplicaciones móviles, para qué se utilizan, quiénes pueden procesarlos y cómo puede ejercer sus derechos."}
      summary={en
        ? ["We use data to operate the marketplace, messaging, support, AI, and notifications.", "Professional profiles are public and may appear in search engines.", "We do not sell personal data.", "You may request access, correction, account deletion, or deletion of specific personal data."]
        : ["Usamos datos para operar el marketplace, mensajes, soporte, IA y notificaciones.", "Los perfiles profesionales son públicos y pueden aparecer en buscadores.", "No vendemos sus datos personales.", "Puede solicitar acceso, corrección, eliminación de su cuenta o eliminación de datos específicos."]}
      sections={en ? EN_SECTIONS : ES_SECTIONS}
      footer={en ? (
        <div>
          <AdvertisingPreferences />
          Review our <Link href="/terminos" className="font-semibold text-[#0089BB] hover:underline">Terms and Conditions</Link>.
        </div>
      ) : (
        <div>
          <AdvertisingPreferences />
          Revise nuestros <Link href="/terminos" className="font-semibold text-[#0089BB] hover:underline">Términos y Condiciones</Link>.
        </div>
      )}
    />
  );
}
