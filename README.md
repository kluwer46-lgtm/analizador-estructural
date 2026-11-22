# Analizador Estructural Pro — Edición final 1.0

Herramienta web sencilla de apoyo académico para realizar análisis estructurales preliminares de **vigas, columnas y pórticos planos 2D**. La idea del proyecto es ayudar a obtener una primera lectura del comportamiento estructural sin la complejidad de un software profesional de diseño.

## ¿Qué permite hacer?

- **Vigas:** modelos simplemente apoyados, empotrados en ambos extremos y en voladizo; carga puntual y carga distribuida uniforme.
- **Columnas:** columna vertical en voladizo, con carga axial y carga horizontal en el extremo superior.
- **Pórticos:** pórtico plano de un vano y un nivel, con dos columnas, uniones rígidas, alturas y apoyos configurables, carga distribuida en la viga y carga horizontal repartida en los nudos superiores.
- Mostrar reacciones, desplazamientos nodales, fuerza axial (N), cortante (V), momento flector (M), deformada y una interpretación en lenguaje sencillo.
- Verificar el equilibrio numérico global de fuerzas y momentos.
- Consultar matrices y diagnósticos numéricos en un apartado avanzado opcional.

## Materiales y secciones

En las propiedades avanzadas se ofrecen módulos de elasticidad de referencia para acero (200 000 000 kN/m²) y concreto (25 000 000 kN/m²), además de un valor personalizado. Son valores orientativos: deben sustituirse por las propiedades correspondientes al material real y al proyecto.

Se pueden definir secciones rectangulares, circulares macizas o ingresar directamente el área A y la inercia I:

- Rectangular: A = b·h; I = b·h³/12.
- Circular maciza: A = πd²/4; I = πd⁴/64.

## Unidades

| Magnitud | Unidad |
|---|---|
| Fuerza | kN |
| Longitud | m |
| Momento | kN·m |
| Módulo E | kN/m² |
| Área A | m² |
| Inercia I | m⁴ |
| Desplazamiento | m |
| Giro | rad |

## Método de cálculo y alcance

El motor utiliza el método matricial de rigidez directa con elementos de pórtico Euler–Bernoulli 2D, tres grados de libertad por nodo (ux, uy, rz), material elástico lineal y análisis de primer orden con pequeñas deformaciones. Se resuelve el sistema de rigidez reducido y se recuperan las reacciones y fuerzas internas.

Convención de signos del diagrama axial: **N positivo = tracción; N negativo = compresión**. Los signos de cortante y momento dependen de los ejes locales del elemento y deben leerse junto con el esquema.

## Límites importantes

Esta aplicación es una herramienta de apoyo académico y de estimación preliminar. **No certifica la seguridad de una estructura y no reemplaza el criterio ni la revisión de un ingeniero estructural.** No realiza diseño normativo completo ni verifica de forma integral resistencia de concreto o acero, cuantías de refuerzo, interacción P-M, pandeo real, efectos P-Delta, imperfecciones, conexiones, flechas admisibles, combinaciones normativas, análisis sísmico ni comportamiento tridimensional. El modelo de pórtico es únicamente de un vano y un nivel. Las propiedades se consideran constantes en cada elemento.

El equilibrio numérico verificado solo indica que las cargas y reacciones del modelo se equilibran dentro de una tolerancia; **no significa que el elemento sea resistente o seguro**. Contrasta los resultados con ejercicios de referencia y solicita revisión profesional antes de cualquier aplicación en una obra real.

## Ejecutar en Windows

1. Instala Python 3.10 o superior.
2. Extrae el ZIP y abre la carpeta `analizador_estructural_avanzado`.
3. Haz doble clic en `iniciar_windows.bat` (o abre CMD en esa carpeta y ejecuta los comandos siguientes).

```bat
py -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
py app.py
```

4. Abre `http://127.0.0.1:5000` en el navegador.

El primer inicio requiere internet para instalar las dependencias. El navegador también necesita internet para cargar las gráficas Plotly desde su CDN. Los cálculos se ejecutan en el servidor Flask.

## Pruebas de referencia

Se incluye `tests/test_solver.py` con tres comprobaciones: viga simplemente apoyada con carga puntual centrada, columna en voladizo con carga axial y horizontal, y equilibrio de un pórtico de un vano. Con las dependencias instaladas, ejecuta `python -m unittest discover -s tests`.

## Publicación web

La aplicación se puede desplegar en un servicio compatible con Python usando `gunicorn app:app`. El archivo `requirements.txt` contiene las dependencias. En Render, configura el comando de inicio como:

```bash
gunicorn app:app
```

## Instalación en celular

La aplicación incluye manifiesto y service worker para instalarse como PWA cuando esté publicada mediante HTTPS. En Android se puede usar Chrome → Instalar aplicación. En iPhone/iPad se abre con Safari → Compartir → Añadir a pantalla de inicio. La interfaz puede quedar en caché, pero los cálculos requieren conexión con el servidor.

## API

Se conservan `POST /api/analyze` para los tres modelos guiados y `POST /api/analyze-model` para modelos 2D personalizados. En el endpoint personalizado, los índices de nodos empiezan en cero y cada apoyo define `[ux, uy, rz]` con 1 para restringido y 0 para libre.


## Actualización 3.1
- Selector independiente de unidades para cargas puntuales (kN, N, kgf, tf).
- Selector independiente de unidades para cargas distribuidas (kN/m, N/m, kgf/m, tf/m).
- Conversión automática a las unidades internas del motor (kN y kN/m) antes de resolver.
- En pórticos, los apoyos se muestran como Empotrado, Fijo (articulado) y Móvil (rodillo).
- Ajustes de diseño responsive para pantallas de celular: formularios, navegación, resultados y tablas adaptables.

**Nota sobre apoyos:** en el modelo 2D actual, el apoyo móvil corresponde a un rodillo sobre una base horizontal: restringe el desplazamiento vertical y permite el horizontal. El apoyo fijo articulado restringe las traslaciones y permite el giro.

**Alcance:** esta actualización mejora la entrada de unidades y la visualización móvil; no constituye una certificación normativa ni valida por sí sola el uso del programa para diseño de estructuras reales.
