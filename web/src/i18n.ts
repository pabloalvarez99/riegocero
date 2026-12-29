export type Lang = "es" | "en";

const es = {
  title: "riegocero",
  tagline: "Cuánto regar y cuándo puede helar, sin comprar sensores.",
  noData: "Todavía no hay una noche real publicada. No mostramos datos inventados.",
  loadError: "No se pudo cargar. Revisa la señal e intenta de nuevo.",
  invented: "DATOS INVENTADOS PARA PROBAR. No sirven para decidir nada.",
  replay: "Reconstrucción de una noche pasada. No es un pronóstico ni un aviso.",
  night: "La noche del",
  parcel: "Tu parcela",
  station: "Estación",
  atParcel: "en la parcela",
  margin: "entre {a} y {b} °C",
  risk: "Riesgo de helada desde las {t}",
  noRisk: "Sin riesgo claro de helada en esta noche",
  chance: "probabilidad de helada: {p} %",
  measured: "La estación midió {v} °C",
  unmeasured: "La estación no tiene dato a esta hora",
  unpublished: "No tenemos permiso para publicar lo que midió la estación",
  copy: "Copiar como mensaje",
  copied: "Copiado",
  smsFrost: "Helada: riesgo desde {t}",
  smsNoFrost: "Helada: sin riesgo claro",
  smsWater: "Riego {d}: {v}",
  smsAssumed: "Con datos supuestos",
  smsNotWarning: "No es un aviso oficial",
  hour: "Hora de la noche",
  play: "Ver la noche",
  pause: "Pausar",
  side: "El valle visto de lado. El aire frío baja y se junta en lo bajo. Altura exagerada {x} veces.",
  plan: "Desde arriba. Mientras más azul, más frío.",
  water: "Riego del {d}",
  theNight: "Cómo baja el frío",
  minutes: "minutos",
  mm: "{v} mm de agua",
  noSystem: "Dinos cómo riegas para calcular los minutos.",
  assumed: "Supuestos, porque falta el dato:",
  miss_soil: "tipo de suelo",
  miss_system: "tipo de riego",
  miss_flow: "caudal del equipo",
  miss_wind: "viento",
  miss_radiation: "radiación solar",
  miss_humidity: "humedad del aire",
  print: "Imprimir la tarjeta",
  sources: "De dónde salen los datos",
  official: "En una emergencia manda la fuente oficial: Dirección Meteorológica de Chile",
  how: "Cómo se calcula",
  howText:
    "De noche el suelo pierde calor hacia el cielo y enfría el aire que toca. Ese aire pesa más, escurre por la ladera como agua lenta y se junta en lo bajo. El cálculo usa el relieve y el tiempo del atardecer; la estación solo sirve para comprobar cuánto nos equivocamos.",
  cut: "Corte de {a} a {b}",
  compass: "N,NE,E,SE,S,SO,O,NO",
};

export type Key = keyof typeof es;

const en: Record<Key, string> = {
  title: "riegocero",
  tagline: "How much to water and when it may freeze, without buying sensors.",
  noData: "No real night has been published yet. We do not show invented data.",
  loadError: "Could not load. Check your signal and try again.",
  invented: "INVENTED TEST DATA. Do not decide anything with it.",
  replay: "Reconstruction of a past night. It is not a forecast or a warning.",
  night: "The night of",
  parcel: "Your plot",
  station: "Station",
  atParcel: "at the plot",
  margin: "between {a} and {b} °C",
  risk: "Frost risk from {t}",
  noRisk: "No clear frost risk on this night",
  chance: "frost probability: {p}%",
  measured: "The station measured {v} °C",
  unmeasured: "The station has no reading at this time",
  unpublished: "We have no permission to publish what the station measured",
  copy: "Copy as a message",
  copied: "Copied",
  smsFrost: "Frost: risk from {t}",
  smsNoFrost: "Frost: no clear risk",
  smsWater: "Water {d}: {v}",
  smsAssumed: "Some data assumed",
  smsNotWarning: "Not a warning",
  hour: "Time of night",
  play: "Watch the night",
  pause: "Pause",
  side: "The valley from the side. Cold air runs downhill and pools in the low ground. Heights stretched {x} times.",
  plan: "From above. Bluer is colder.",
  water: "Irrigation for {d}",
  theNight: "How the cold comes down",
  minutes: "minutes",
  mm: "{v} mm of water",
  noSystem: "Tell us how you irrigate to get the minutes.",
  assumed: "Assumed, because we lack it:",
  miss_soil: "soil type",
  miss_system: "irrigation system",
  miss_flow: "equipment flow rate",
  miss_wind: "wind",
  miss_radiation: "solar radiation",
  miss_humidity: "air humidity",
  print: "Print the card",
  sources: "Where the data comes from",
  official: "In an emergency the official source rules: Chile's weather service",
  how: "How it is computed",
  howText:
    "At night the ground loses heat to the sky and cools the air touching it. That air is heavier, drains down the slopes like slow water and pools in the low ground. The model uses the terrain and the weather at dusk; the station is only used to check how wrong we are.",
  cut: "Cut from {a} to {b}",
  compass: "N,NE,E,SE,S,SW,W,NW",
};

const table = { es, en };

export function t(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  return (table[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
}

export function num(lang: Lang, v: number, digits = 1): string {
  return v.toLocaleString(lang === "es" ? "es-CL" : "en-GB", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function compass(lang: Lang, bearing: number): string {
  return table[lang].compass.split(",")[Math.round((((bearing % 360) + 360) % 360) / 45) % 8]!;
}
