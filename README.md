[English version](README.en.md)

# riegocero

**Ante una emergencia, llama: 131 ambulancia, 132 Bomberos, 133 Carabineros.** Los issues de GitHub son para problemas de la página; nadie los lee al momento.

Cuánto regar hoy un huerto con goteo, sin comprar sensores.

> **Nadie ha probado todavía esta tarjeta en un huerto real.** Pruébala primero en una hilera corta ([guía de prueba](docs/prueba-en-campo.md)).
> **Los avisos de helada están apagados.** Para heladas y emergencias, la fuente oficial: [Dirección Meteorológica de Chile](https://www.meteochile.gob.cl/).

## Qué problema resuelve y para quién

Para quien tiene un huerto chico y no tiene sensores ni estación del tiempo. Dice cuántos minutos abrir el riego hoy, con su margen de error. Está pensado para huertos entre Copiapó y Curicó.

<img src="docs/card.png" alt="Tarjeta de riegocero en un teléfono para una parcela de ejemplo: 1 riego de 133 minutos, con su margen de error y el aviso de que no considera la sal" width="340">

*Captura del 29 de diciembre de 2026, con una parcela de ejemplo.*

## Cómo se usa en tres pasos

1. **Contesta** comuna, cultivo y goteros.
2. **Lee la tarjeta de hoy.** Al día siguiente, di si regaste lo que decía.
3. **Revisa la tierra con la mano** donde están las raíces, como explica la tarjeta. Si está débil o dudas, riega.

## Qué tan confiable es

**Comparada con 7 huertos de ensayos chilenos** ([detalle](docs/trials-comparison.md)):
- **4 de 7 calzan**: diferencia de hasta 15 % en el agua de la temporada.
- **3 piden de más: entre 29 y 76 % más agua** que la aplicada.
- En un cálculo de INIA para palto, de febrero a mayo la tarjeta da entre 19 y 32 % **menos**.

Es una comparación con el clima de esas temporadas, no una prueba en terreno.

**Cuándo se queda corta:**
- En un huerto muy denso puede necesitar **15 a 20 % más** agua de la que dice ([detalle](DATA.md#crop-coefficients)).
- Si pasan 7 días sin agua (riego por turnos), al volver pide solo el **49 %** de lo que la planta gastó desde el riego anterior: cerca de la mitad. Con 4 días, el 70 %; con 2, el 86 %. En la simulación, casi todas las parcelas (94 %) pasaron sed en algún momento con 7 días ([detalle](docs/water-turns.md)).

**Además:**
- En una temporada simulada gastó 16,5 % más agua de la que usó el cultivo (14,9 % escurrió bajo las raíces), con 0,6 días de sed en promedio y algunos casos mucho peores ([detalle](docs/season-test.md)).
- El total del día casi no se distingue de una multiplicación simple ([detalle](docs/dose-comparison.md)).
- Solo por el pronóstico del tiempo puede errar en torno a 30 % ([detalle](DATA.md#how-far-the-cards-figure-may-be-off)).
- Las heladas siguen apagadas. En la prueba final, con 15 estaciones de CEAZA-Met (ceazamet.cl) que nadie había mirado, inviernos 2024 a 2026, el cálculo (física de la noche más un ajuste estadístico) atrapó 124 de 217 noches con helada, contra 112 del mejor método simple. Aun así deja pasar cerca de 4 de cada 10, y 7 de cada 10 avisos serían falsos ([detalle](docs/frost-holdout.md)).

## Qué NO hace

- **No considera la sal** del agua ni del suelo ([detalle](docs/saline-water.md)).
- No avisa heladas.
- No considera el riego por turnos.
- No pregunta cuánta sombra da tu huerto: si es joven o abierto, pide de más.
- No mide tus goteros ni tu tierra, y no reemplaza a tu asesor de riego.

## Cómo ayudar

- Prueba en una hilera corta y cuenta cómo te fue, sin nombres ni ubicación exacta.
- ¿Una cifra te parece peligrosa? [Avísanos](SECURITY.md).
- ¿Programas o sabes de riego? Mira [CONTRIBUTING.md](CONTRIBUTING.md) y las [primeras tareas](docs/first-tasks.md).

## Cómo correrlo

Necesitas Rust estable (con `wasm32-unknown-unknown`) y Node.js 22:

```sh
cd web
npm ci
npm run dev
```

Todas las pruebas: `./ci.sh` (pide además Python 3 y Chromium).

## Licencia

Código: [MIT](LICENSE). Copyright (c) 2026 Pablo Figueroa Álvarez. Datos y atribuciones: [DATA.md](DATA.md) y [THIRD_PARTY.md](THIRD_PARTY.md). El [código de conducta](CODE_OF_CONDUCT.md) se adapta de Contributor Covenant 2.1, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
