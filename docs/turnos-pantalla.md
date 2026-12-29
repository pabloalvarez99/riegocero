# Turn irrigation screen: sketch and texts (not in the app)

Sketch: [turnos-boceto.html](turnos-boceto.html) (`#sol` puts a white veil over it, to imitate sun on the screen). It follows
the design by the data role, approved by the engine role on 29 December 2026 for a sketch and texts only. Nothing here
computes; the figures and cases are examples. The comuna comes from the question the page already asks.

Before any code: the longest duration (the one that says «No alcanza») has to use the season's LOW ET0 and Kc, not the
90th percentile, or it says «No alcanza» too often.

## Texts

| Where | es-CL | en |
|---|---|---|
| 1 | ¿Qué tienes sembrado? · Maíz, Choclo, Poroto seco, Poroto verde, Cebolla, Zapallo, Zapallo italiano, Otra cosa | What have you planted? · Maize, Sweet corn, Dry beans, Green beans, Onion, Squash, Zucchini, Something else |
| 2 | Moja un poco un puñado de tu tierra y apriétalo. ¿Qué hace? | Wet a handful of your soil a little and squeeze it. What does it do? |
| 2 | Casi no hace bola (arenosa) · Hace bola y se desarma (franco arenosa) · Hace bola y se deja moldear un poco (franca) · Hace una cinta entre los dedos (arcillosa) · No sé, o no tengo tierra a mano | Hardly makes a ball (sandy) · Makes a ball that falls apart (sandy loam) · Makes a ball you can mould a little (loam) · Makes a ribbon between the fingers (clay) · I do not know, or have no soil at hand |
| 3 | ¿Cada cuántos días te toca el agua? · Otro número de días · No tiene fecha fija · No necesitas saber tu caudal. | Every how many days is your turn? · Another number of days · No fixed date · You do not need to know your flow. |
| 4 | ¿Pasa algo de esto en tu paño? · Está recién sembrado o creciendo · Hay tosca o piedra antes de la raíz · El agua o la tierra son salinas · Está en ladera y el agua corre · El turno no alcanza a mojar todo · Nada de esto | Is any of this true of your plot? · Just sown or still growing · Hardpan or stone above the roots · Salty water or soil · On a slope where water runs off · The turn does not wet all of it · None of these |
| No alcanza | Tu cultivo va a pasar cerca de [N] días con sed, o más, si el agua llega a tiempo. No dice cuánta cosecha se pierde. | **Not enough.** Your crop will spend about [N] days thirsty, or more, if the water comes on time. It does not say how much harvest is lost. |
| No alcanza | Mañana: con el agua de tu turno, cuida primero lo que esté en su momento delicado: [por cultivo]. Cubre el suelo entre hileras con paja o aserrín y saca las malezas. | Tomorrow: with the water of your turn, look first after what is at its delicate moment: [by crop]. Cover the soil between rows with straw or sawdust and pull the weeds. |
| No sé | Puede alcanzar o no. Lo dice la tierra: haz la prueba de la mano. [filas de su suelo] | **I do not know.** It may be enough or not. The soil tells: do the hand test. |
| Debería alcanzar | Solo si el agua llega a tiempo y tu turno moja hasta las raíces. Supone que en tu turno entraron cerca de [X] m³ por hectárea. Si entró menos, te dura menos. | **It should be enough.** Only if the water comes on time and your turn wets down to the roots. It assumes about [X] m³ per hectare went in. If less did, it lasts less. |
| Debería alcanzar | Mañana: [1 arena, 3 arcilla] días después de regar, cava hasta las raíces y mira si está mojado. El día antes del turno, prueba de nuevo con la mano. Si no mojó hasta abajo, esta respuesta no vale. | Tomorrow: [1 sand, 3 clay] days after watering, dig to the roots and see whether it is wet. The day before your turn, do the hand test again. If it did not wet to the bottom, this answer does not hold. |
| All | Esta cuenta no se ha comprobado en terreno en tu zona. La prueba de la mano manda. · Clima de tu comuna, día y hora. Fuentes. | This has not been checked in the field in your area. The hand test rules. · Your comuna's weather, day and time. Sources. |

## Walked as a furrow irrigator, sun on the screen, not knowing the flow

My own walk on the sketch at 360 px, not a test with a farmer.

Fixed in the sketch:
- Buttons came out in tiny type (an invalid style rule): 19 px bold.
- «Toma tierra húmeda» fails before a turn, when the soil is dry: it now says to wet a handful.
- A turn with no fixed date had no answer: «No tiene fecha fija» (answers «No sé»).

Open, for the design:
- «[X] m³ por hectárea» means nothing to someone who does not know the flow and cannot check it. The check they can do is
  digging to see how deep it got wet; the answer should lead with that.
- With the soil unknown the answer is «No sé», and the hand test then has no soil row to show: it needs the card's
  wording for unknown soil.
- The checklist needs large ticks and a «Siguiente» button; a plain «☐» is hard to see in the sun.
- Seven crops and «Otra cosa» do not fit one screen; «Otra cosa» has to say what happens: «No sé».
- Under the white veil the buttons and the three answers still read; lines in normal weight fade first. «Si entró menos,
  te dura menos» and «Si no mojó hasta abajo, esta respuesta no vale» are conditions and have to be bold.
