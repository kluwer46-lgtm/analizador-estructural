# Analizador Estructural Pro — Versión 4.2 (modo directo)

Herramienta educativa de análisis estructural plano 2D para vigas, columnas y pórticos sencillos. Esta versión elimina el inicio de sesión, el registro, el panel de opiniones, la analítica y la conexión con Supabase. No recopila cuentas ni comentarios.

## Funciones
- Método matricial de rigidez directa para pórticos planos 2D.
- Elementos Euler–Bernoulli, 3 grados de libertad por nodo.
- Modelos guiados de vigas, columnas en voladizo y pórticos planos sencillos.
- Cargas puntuales y distribuidas según los campos disponibles.
- Reacciones, desplazamientos, fuerzas axiales, cortantes y momentos.
- Diagramas y deformada 2D; el rango de los ejes queda fijo para que cambiar la amplificación no altere el zoom.
- Diagnóstico de estabilidad matricial y equilibrio numérico.

## Alcance normativo — importante
**La versión 4.0 NO realiza diseño ni certifica cumplimiento del RNE.** El estado normativo permanece como **NO IMPLEMENTADO / NO EVALUADO**. El solucionador calcula respuesta elástica lineal de un modelo 2D con pequeñas deformaciones y uniones rígidas. No crea combinaciones reglamentarias completas ni verifica resistencia, servicio, ductilidad, detallado, estabilidad de segundo orden, derivas sísmicas, cimentaciones, conexiones o interacción suelo-estructura.

No interpretes “análisis resuelto” o “equilibrio verificado” como “cumple” o “seguro”. No usar para dimensionar, aprobar, construir o intervenir estructuras reales. Los resultados son académicos y deben ser revisados independientemente por un profesional competente.

### Normativa peruana que debe revisarse para una futura implementación
- RNE E.020 Cargas.
- RNE E.030 Diseño Sismorresistente (consultar texto consolidado vigente y modificatorias).
- RNE E.050 Suelos y Cimentaciones cuando corresponda.
- RNE E.060 Concreto Armado, si el material es concreto armado.
- RNE E.070 Albañilería, si el sistema incluye albañilería.
- RNE E.090 Estructuras Metálicas, si el material es acero.

Las verificaciones dependen del uso, ubicación, suelo, sistema, material, geometría, secciones, refuerzo/perfiles, cargas y combinaciones. No basta con conocer N, V y M para declarar que una viga, columna o pórtico cumple.

## Instalación en Windows
1. Instala Python 3.10 o superior.
2. Extrae el ZIP y abre la carpeta `analizador_estructural_avanzado`.
3. Ejecuta `iniciar_windows.bat`, o manualmente:

```bat
py -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
py app.py
```

4. Abre `http://127.0.0.1:5000`. Plotly se carga desde CDN, por lo que el navegador requiere conexión a internet para las gráficas.

## Pruebas
Ejecuta `python -m unittest discover -s tests -v` desde la carpeta del proyecto. Son pruebas de referencia del solucionador, no validación normativa.


## Cambios de la versión 4.2

- Se simplificó la presentación: se retiró de la interfaz el apartado «Ver análisis avanzado» y la exposición de matrices globales y reducidas.
- Se mantienen los resultados académicos principales: reacciones, desplazamientos, fuerzas axiales, cortantes, momentos, deformada e interpretación.
- En los tres módulos se puede seleccionar concreto de peso normal, acero o propiedades personalizadas.
- Para concreto de peso normal, el módulo se calcula automáticamente con `Ec = 4700 × √f'c` en MPa, según RNE E.060, numeral 8.5.2 (ecuación 8-3). El programa convierte el resultado a kN/m² para el solucionador.
- Para acero se usa como referencia `E = 200 000 MPa`, valor indicado por E.060, numeral 8.5.5 para acero de refuerzo no preesforzado. No debe confundirse con la especificación de todos los tipos de acero o aleaciones; use el dato del material cuando corresponda.
- Se permite introducir E personalizado con respaldo de ensayo, ficha técnica o especificación.
- En el módulo de pórtico, esta versión aplica una sección y un módulo E comunes a todos los elementos del modelo. No permite todavía asignar secciones/materiales distintos a vigas y columnas.
- La selección del material y E definen rigidez para el análisis elástico; no constituyen una comprobación de resistencia ni de cumplimiento RNE.

### Referencia normativa y límites
La fórmula `Ec = 4700√f'c` aplica a concreto de peso unitario normal (aproximadamente 2300 kg/m³), con f'c expresada en MPa. Para concretos de otro peso unitario, la E.060 contempla una expresión distinta en 8.5.1. La norma permite valores alternativos de Ec respaldados por ensayos en 8.5.3. La aplicación no modela todavía concreto liviano, módulo secante obtenido por ensayo, secciones agrietadas ni rigideces efectivas de diseño. Por tanto, el valor automático es una referencia de análisis elástico inicial, no un valor universal.

Referencia: Reglamento Nacional de Edificaciones, Norma E.060 Concreto Armado, numeral 8.5.2 y 8.5.5. Documento oficial: https://cdn.www.gob.pe/uploads/document/file/2686419/E.060%20Concreto%20Armado%20DS%20N%C2%B0%20010-2009.pdf

**Alcance académico:** el programa no certifica diseños ni determina la seguridad de estructuras reales. Los resultados requieren revisión independiente y no sustituyen el criterio de profesionales competentes.


## Vista 3D de la deformada (actualización visual)

La deformada ahora se representa mediante una escena Plotly 3D con perspectiva, ejes X/Y y profundidad Z, geometría original punteada y deformada amplificada. La cámara se puede girar y la escala gráfica permanece estable entre actualizaciones.

**Alcance:** el solucionador sigue siendo de análisis estructural plano 2D. La coordenada Z de la visualización es cero; la perspectiva 3D no implica análisis espacial ni calcula deformaciones fuera del plano. La amplificación es exclusivamente gráfica y los resultados numéricos se mantienen en unidades reales.


## Corrección de visualización 3D erguida (v4.3)

Se corrigió el mapeo de ejes de la vista Plotly: la coordenada horizontal estructural X se representa en el eje X de la escena, la coordenada vertical estructural Y se representa en el eje Z (vertical de Plotly) y el eje Y de la escena representa únicamente la profundidad visual. Esto evita que el pórtico aparezca acostado.

La cámara inicia casi frontal, con ligera perspectiva, orientación vertical explícita y proporción de escena que prioriza la altura. Los límites se calculan con la geometría original y deformada para reducir recortes. Se conserva la amplificación visual automática y se distingue la geometría original (gris punteado) de la deformada (naranja).

El solucionador continúa siendo 2D. La profundidad visual se mantiene en cero; no representa rigidez ni desplazamientos fuera del plano.


## Versión 4.4 — vista 3D sin ampliación automática

- Se eliminó el factor de amplificación gráfica: la deformada se dibuja a escala 1:1.
- Se desactivó el zoom mediante rueda y no se aplica auto-zoom al actualizar.
- Se fijan los rangos de los ejes a partir de la geometría completa para mantener el encuadre.
- Las barras incluyen caras frontal/posterior y cantos para aportar volumen 3D parcial.
- La cámara inicia de frente, con columnas verticales y vigas horizontales.
- El solucionador y sus grados de libertad no se modifican: el análisis permanece 2D. La profundidad solo es visual.


## Actualización v4.5 – visualización de deformada

Se recuperó la visualización de la forma deformada para vigas, columnas y pórticos. La vista compara la geometría original (azul) con la deformada calculada (naranja) y permite seleccionar un factor de amplificación exclusivamente visual (1× a 250×). Los desplazamientos y resultados numéricos del análisis no se modifican al cambiar la escala gráfica. Se actualizó la versión de caché del service worker para que los dispositivos instalados descarguen los archivos nuevos.
