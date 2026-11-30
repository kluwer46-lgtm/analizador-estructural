# Analizador Estructural Pro — Versión 3.7

Herramienta educativa de análisis estructural plano 2D para vigas, columnas y pórticos sencillos. No es un software profesional certificado ni está validado para diseño, aprobación o construcción de estructuras reales.

## Funciones actuales

- Análisis 2D mediante el método matricial de rigidez directa.
- Elementos de pórtico plano Euler–Bernoulli con tres grados de libertad por nodo: desplazamiento horizontal, desplazamiento vertical y giro.
- Modelos guiados de vigas, columnas en voladizo y pórticos planos de un vano y un nivel.
- Cargas puntuales y distribuidas según las opciones disponibles en cada módulo.
- Resultados de reacciones, desplazamientos, fuerzas axiales, cortantes y momentos.
- Gráficas 2D de esfuerzos y deformada, con amplificación visual seleccionable.
- Diagnóstico numérico de equilibrio y matrices del análisis.
- Se retiró el panel de combinaciones escalares independientes para evitar confundirlo con una evaluación normativa del modelo.

## Cambios de la versión 3.4

- Se retiró el módulo experimental espacial 3D y su editor JSON.
- Se retiraron las vistas 3D de geometría y las vistas axonométricas de deformación.
- Se conservó la visualización plana 2D de la estructura.
- La deformada se actualiza sobre la misma gráfica Plotly, sin transiciones animadas, con geometría original y deformada diferenciadas, ejes ajustados a los datos y amplificación automática o manual.
- Se actualizó el identificador de caché de la aplicación para evitar que el navegador siga mostrando archivos de versiones anteriores.

## Unidades

| Magnitud | Unidad interna |
|---|---|
| Fuerza | kN |
| Longitud | m |
| Momento | kN·m |
| Módulo de elasticidad | kN/m² |
| Área | m² |
| Inercia | m⁴ |
| Desplazamiento | m |
| Giro | rad |

## Alcance normativo y seguridad

El programa **no implementa ni verifica de forma integral el Reglamento Nacional de Edificaciones (RNE)**. El estado normativo se presenta explícitamente como “NO EVALUADO”; el equilibrio matemático no es un veredicto de seguridad. El panel de combinaciones escalares independientes fue retirado. El motor actual no genera ni analiza de forma integral los casos y envolventes normativos, ni cubre todas las verificaciones sísmicas, de detallado, estabilidad, cimentaciones, conexiones, materiales y sistemas estructurales aplicables.

No usar los resultados para dimensionar, aprobar, construir o intervenir estructuras reales. El programa no emite certificados ni acredita cumplimiento normativo. Un proyecto real requiere definir las normas aplicables al uso, ubicación, suelo, material y sistema estructural; verificar sus ediciones vigentes; y realizar una revisión independiente bajo responsabilidad de profesionales competentes.

## Ejecutar en Windows

1. Instala Python 3.10 o superior.
2. Extrae el ZIP y abre la carpeta `analizador_estructural_avanzado`.
3. Ejecuta `iniciar_windows.bat`, o usa: 

```bat
py -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
py app.py
```

4. Abre `http://127.0.0.1:5000`.

El navegador necesita conexión para cargar Plotly desde su CDN.

## Pruebas

Ejecuta `python -m unittest discover -s tests -v` desde la carpeta del proyecto. Las pruebas incluidas son pruebas de referencia del solucionador 2D; no constituyen validación normativa ni certificación.

## API

- `POST /api/analyze`: modelos guiados de vigas, columnas y pórticos.
- `POST /api/analyze-model`: modelos 2D personalizados.

## Versión 3.5 (cambios heredados)
- Retirado de la interfaz el panel “Acciones y combinaciones”.
- Retirado el endpoint de combinaciones escalares aisladas.
- La salida distingue análisis matemático de cumplimiento normativo; el estado normativo se indica como NO EVALUADO.

## Versión 3.6 — cuentas locales y mejora continua

Esta versión añade un prototipo local de cuentas y analítica agregada:

- Registro e inicio/cierre de sesión con correo y contraseña.
- Clasificación de cuenta pública o institucional pendiente. Una cuenta solo se clasifica como institucional autorizada si el dominio está incluido en `AEP_INSTITUTION_DOMAINS`.
- Contraseñas almacenadas mediante hash seguro de Werkzeug; cookies de sesión `HttpOnly` y `SameSite=Lax`; protección CSRF para formularios y operaciones de analítica.
- Estadísticas diarias agregadas por evento y grupo de cuenta, solo si el usuario marca la casilla opcional de analíticas al registrarse. No se guardan identificadores de usuario en la tabla de analíticas ni modelos estructurales enviados al solucionador.
- Envío voluntario de sugerencias y panel administrativo local.
- Base SQLite persistente en `instance/analizador_pro.sqlite3`.

### Limitaciones del modo local

El modo local **no envía correos**, no confirma que una dirección pertenezca a una institución y no sincroniza datos entre computadoras. La opción institucional queda como pendiente si su dominio no está configurado. Para pruebas, se puede autorizar una lista de dominios con la variable `AEP_INSTITUTION_DOMAINS`, separada por comas. Esa lista es una regla local de clasificación, no una verificación de identidad ni una autorización de la institución.

Para habilitar el panel de administración, define `AEP_ADMIN_EMAIL` antes de iniciar el servidor y registra una cuenta con exactamente ese correo. Para conservar sesiones entre reinicios, configura una clave fija y privada en `AEP_SECRET_KEY`. En Windows PowerShell, por ejemplo:

```powershell
$env:AEP_ADMIN_EMAIL="admin@ejemplo.edu.pe"
$env:AEP_INSTITUTION_DOMAINS="ejemplo.edu.pe, instituto.edu.pe"
$env:AEP_SECRET_KEY="reemplaza-por-una-clave-larga-aleatoria"
py app.py
```

La cuenta administradora debe ser creada por la persona responsable del equipo. No compartas la clave secreta ni uses contraseñas reutilizadas. La base de datos local contiene correos y comentarios; protege el equipo y no compartas el archivo SQLite.

### Prueba local

1. Ejecuta `iniciar_windows.bat` e ingresa a `http://127.0.0.1:5000`.
2. Crea una cuenta pública o institucional pendiente.
3. Si aceptaste analíticas opcionales, inicia sesión y utiliza los módulos. Se acumulan contadores diarios por tipo de evento, sin asociarlos a una persona concreta. Si no aceptaste, el programa no registra esos eventos.
4. Envía una sugerencia desde el panel inferior.
5. Si configuraste `AEP_ADMIN_EMAIL`, inicia sesión con esa cuenta y abre `/admin` para revisar contadores y sugerencias.

El inicio de sesión es necesario para usar los endpoints de análisis en esta versión. El modo local no debe exponerse directamente a internet. Para uso multiusuario se requiere despliegue HTTPS, correo transaccional, política de privacidad, controles de seguridad adicionales y revisión técnica.

### Nuevos endpoints

- `GET/POST /register`: registro.
- `GET/POST /login`: inicio de sesión.
- `POST /logout`: cierre de sesión.
- `POST /api/analytics/event`: contador agregado de eventos permitidos.
- `POST /api/feedback`: recepción de comentarios voluntarios.
- `GET /admin`: panel local para la cuenta administradora.

Los endpoints `/api/analyze` y `/api/analyze-model` requieren una sesión iniciada y token CSRF.


## Versión 3.7 — interfaz y centro de opiniones

- Rediseño responsive de inicio de sesión y registro: tipografía adaptable, campos uniformes, estados de foco, espaciado y ajuste para móviles.
- Panel administrativo reorganizado con indicadores de cuentas, opiniones y pendientes.
- Opiniones clasificadas (sugerencia, error, interfaz, resultado u otro).
- Seguimiento de cada opinión: pendiente, en revisión, en desarrollo y resuelto.
- Exportación CSV de opiniones desde el panel administrativo.
- Las opiniones se consultan iniciando sesión con la cuenta administradora en `/admin`, sección “Opiniones y reportes”.
- Se mantiene la opción de analítica agregada voluntaria.

### Importante: estado de publicación

La versión 3.7 continúa siendo local y utiliza SQLite. Se incluye un `Procfile` como referencia de arranque WSGI y `.env.example` como plantilla de configuración, pero **esto no significa que ya esté lista para publicar datos reales en un servidor público**. Antes de producción se debe migrar el acceso a datos a PostgreSQL (el código actual usa SQL SQLite), implementar correo transaccional con tokens de verificación de un solo uso, configurar HTTPS, migraciones de esquema, copias de seguridad, límites de solicitudes, política de privacidad y pruebas de seguridad. No expongas esta versión directamente a internet ni guardes secretos en el repositorio.

### Consultar las opiniones

1. Configura `AEP_ADMIN_EMAIL` antes de iniciar el programa.
2. Registra una cuenta usando exactamente ese correo.
3. Inicia sesión y abre `/admin` (o usa el acceso de administración si aparece en la barra).
4. En “Opiniones y reportes” puedes cambiar el estado y exportar un CSV.

La cuenta administradora debe crearse bajo control de la persona responsable del programa. No compartas el archivo SQLite, ya que contiene correos y comentarios de usuarios.
