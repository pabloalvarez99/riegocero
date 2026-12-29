# riegocero

*En español simple. [Read in English](README.md).*

**Cuánto regar hoy, sin comprar sensores.**

> **Estado: desarrollo temprano. Nadie ha probado todavía esta tarjeta en un huerto real.** No es un pronóstico ni un aviso oficial. Antes de usarla en tu campo, pruébala solo en una hilera corta: [guía de prueba de dos semanas](docs/prueba-en-campo.md).
>
> **Los avisos de heladas están apagados.** En una emergencia o ante riesgo de helada manda siempre la fuente oficial: **[Dirección Meteorológica de Chile](https://www.meteochile.gob.cl/)**.

<p align="center">
  <img src="docs/card.png" alt="Tarjeta real de riegocero en el teléfono: 1 riego de 133 minutos, margen de error de más o menos 30 %, advertencia de agua salina, prueba de la humedad de la tierra con la mano y fuente del pronóstico Open-Meteo" width="340">
</p>

## Qué problema resuelve

Quien cultiva una parcela o un huerto chico casi nunca tiene sensores enterrados junto a las raíces ni una estación meteorológica propia. Todos los días tiene que decidir cuántos minutos abrir el riego: si se queda corto, la planta pasa sed; si se pasa de largo, el agua escurre por debajo de las raíces y se pierde.

**riegocero** entrega una sola tarjeta clara en el teléfono —pensada para mala señal, que se puede imprimir o copiar como mensaje de texto y que no pide cuentas ni guarda datos fuera de tu celular— con los minutos de riego de hoy, en cuántos pulsos darlos si la tierra no aguanta toda el agua de una vez, su margen de error y cómo comprobar la tierra con la mano antes de obedecer la cifra.

## Cómo se usa en tres pasos

1. **Elige tu comuna, tu cultivo y tus goteros** en el formulario *«Tu cifra de hoy»* (sin dibujar nada; funciona en las 345 comunas de Chile continental e insular, [DATA.md](DATA.md#comunas)). Si tu huerto está en la ventana del valle de Talhuén (Ovalle), también puedes dibujar las esquinas de tu parcela sobre el relieve.
2. **Mira la tarjeta y contesta con la verdad al día siguiente** a *«¿Regaste ayer lo que decía?»* (*Sí*, *Menos* o *No regué*). Tus respuestas quedan guardadas únicamente en tu teléfono; a Open-Meteo solo sale la posición redondeada a unos 11 km (`0,1°`).
3. **Escarba donde están las raíces y haz la prueba de la bola de tierra con la mano** que muestra la misma tarjeta ([DATA.md](DATA.md#soil-moisture-check-every-card)). Si la tierra se desarma o queda débil, toca regar diga lo que diga la cifra; si vas a probar la tarjeta por primera vez, hazlo solo en 10 a 20 plantas con llave aparte ([docs/prueba-en-campo.md](docs/prueba-en-campo.md)).

## Qué tan confiable es (lo bueno y lo malo, medido)

Todas las cifras siguientes están medidas con guiones del repositorio y explicadas en `docs/` y `DATA.md`. **Ninguna viene de haber regado un huerto real con esta página.**

- **Error del pronóstico diario en la cifra (`±30 %` solo por el tiempo):** comparando la evaporación (`ET0`) calculada con el pronóstico del día anterior contra la de 6 estaciones del valle del Limarí en `6.235` días-estación (2024–2026), la diferencia media es `0,54 mm/día` y 8 de cada 10 días caen entre `0,71` y `1,22` veces lo pronosticado ([DATA.md](DATA.md#how-far-the-cards-figure-may-be-off)). Tu suelo, tus goteros reales, la sombra del huerto y la lluvia pueden sumar más error. Con los datos completos de la estación, nuestra ecuación coincide con la de la red a `0,08 mm/día` en `10.408` días-estación ([DATA.md](DATA.md#measured-water-on-station-days)).
- **Comparada con 7 ensayos chilenos publicados (4 calzan, 3 piden mucha más agua):** corriendo el motor día a día con el clima histórico sin ajustar nada después ([docs/trials-comparison.md](docs/trials-comparison.md)), en **4 de 7 huertos** (dos de mandarinos y dos de paltos en Limarí) quedamos dentro de `15 %` del agua aplicada (`0,93` a `1,15` veces); **en los otros 3 huertos pedimos entre `29 %` y `76 %` más agua** de la que se aplicó (`+29 %` mandarino en Camarico, `+62 %` palto en Tabalí, `+76 %` uva de mesa en Santa María). En un cálculo mensual de paltos en Quillota, el total anual difiere en `5 %`, pero **entre febrero y mayo la tarjeta da entre `19 %` y `32 %` menos agua** que la tabla de INIA ([docs/trials-comparison.md](docs/trials-comparison.md#by-month-avocado-near-quillota)). Como la tarjeta no pregunta cuánta sombra da el huerto, **en un parrón muy cerrado puede quedarse corta en `15` a `20 %`**, y en un huerto joven o abierto pide de más ([DATA.md](DATA.md#crop-coefficients), [docs/trials-comparison.md](docs/trials-comparison.md#where-it-fits-and-where-it-does-not)).
- **Comparada con la multiplicación simple (`ET0 × Kc`):** en la cantidad total del día **no le ganamos al método simple**: la mediana es `1,03` veces él (entre `0,86` y `1,28` en 780 casos, [docs/dose-comparison.md](docs/dose-comparison.md#where-we-do-not-win)). Además, **después de una semana sin regar reponemos poco** (mediana `0,15` del gasto de 7 días), porque no metemos de golpe más agua de la que cabe en el bulbo húmedo. Lo que sí aporta, según nuestro propio modelo de suelo, es partir el riego en pulsos en el `22 %` de los casos (donde un solo turno botaría `51 %` del agua hacia abajo) y avisar en el `2 %` de los casos en que el equipo no alcanza ni regando las 24 horas ([docs/dose-comparison.md](docs/dose-comparison.md#where-we-differ-usefully-according-to-our-own-soil-model)).
- **¿Se corrige sola cuando el pronóstico viene sesgado o llueve?** En simulaciones de 14 días sobre `77.376` parcelas ([docs/self-correction.md](docs/self-correction.md)): si el pronóstico se queda corto un `30 %` todos los días, las parcelas con sed desde el día 4 bajan de `79 %` a `17 %` (pero durante los 14 días completos **igual sufren sed el `37 %`**, y **el `58 %` si además dejas de regar cada cuarto día**). Si anuncian lluvia que nunca cae y el suelo partió lleno esa mañana, la tarjeta hace esperar y al día siguiente **pierde más del `5 %` del agua en el `20 %` de las parcelas** (frente a `0 %` si no hubiera esperado, [docs/self-correction.md](docs/self-correction.md#water-lost-when-it-rains-or-is-said-to)).
- **Por qué no avisa de heladas:** en `11.631` noches de invierno (27 estaciones, 2024–2026, `142` noches bajo cero), nuestro modelo físico ajustado atrapa más heladas (`87` de `142`) que bajar el pronóstico a la altura de la estación (`65` de `142`) o corregir su error horario (`66` de `142`), pero **se le pasan cerca de 4 de cada 10 heladas y 7 de cada 8 alarmas son falsas** (solo `13 %` se cumplen, [docs/frost-simple.md](docs/frost-simple.md)). Corregir omisiones reales de sol y suelo en la física tampoco mejoró ese acierto ([docs/frost-cold-bias.md](docs/frost-cold-bias.md)). Por eso los avisos de helada están desactivados.

## Qué NO hace

- **No pronostica ni alerta de heladas.** El dibujo nocturno del valle de ejemplo muestra solo por dónde escurre el aire frío, sin temperaturas ni avisos ([docs/frost-simple.md](docs/frost-simple.md)).
- **No considera la sal del agua ni del suelo.** Con agua de pozo salobre (frecuente en Copiapó y Huasco) puede hacer falta más agua para lavar sales de las raíces, o dañar cultivos sensibles como el palto ([docs/saline-water.md](docs/saline-water.md)).
- **No mide cuánta sombra da tu huerto ni el caudal real de tus goteros desgastados.** Tampoco recorta sola la cifra cuando tienes escasez de agua: solo muestra qué encontraron ensayos de INIA sobre las etapas más delicadas ([docs/short-water.md](docs/short-water.md)).
- **El formulario rápido es solo para goteo** y usa el pronóstico del pueblo principal de tu comuna (que puede diferir de tu huerto por altura o cercanía al mar). Para aspersión, microaspersión o surco, hoy solo existe el dibujo dentro de la ventana del valle de Talhuén.
- **No reemplaza mirar la tierra ni a tu asesor de riego.** Tampoco ha sido validado en terreno en ningún huerto todavía ([docs/prueba-en-campo.md](docs/prueba-en-campo.md)).

## Cómo ayudar

- **Probar en una hilera corta sin arriesgar tu huerto** siguiendo el protocolo de 14 días ([docs/prueba-en-campo.md](docs/prueba-en-campo.md)) y compartir la tabla de minutos y humedad al tacto (sin mandar nombres ni ubicación exacta).
- **Reportar un consejo equivocado o peligroso, un dato erróneo o un fallo** usando las plantillas de *Issues* del repositorio, o mediante el reporte privado de seguridad de GitHub si alguien podría dañar su cultivo ([SECURITY.md](SECURITY.md)).
- **Contribuir código, datos abiertos o revisiones agronómicas:** lee cómo correr todas las pruebas con `./ci.sh` en [CONTRIBUTING.md](CONTRIBUTING.md) y mira cinco tareas concretas para empezar en [docs/first-tasks.md](docs/first-tasks.md).

## Licencia

MIT. Ver [LICENSE](LICENSE). Los avisos y atribuciones de datos y terceros están en [DATA.md](DATA.md) y [THIRD_PARTY.md](THIRD_PARTY.md).
