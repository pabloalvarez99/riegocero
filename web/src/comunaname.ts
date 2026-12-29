// The list of comunas comes from GeoNames, which writes many without their accents. They are put
// back when shown; the name kept in the data and on the phone stays as the list has it. The
// spellings are GeoNames' own alternate names, and San Fabián and O'Higgins added by hand.
const SPELT = [
  "Aisén", "Alhué", "Chaitén", "Chépica", "Chillán", "Cochamó", "Colbún", "Combarbalá", "Conchalí", "Concón",
  "Constitución", "Copiapó", "Curacautín", "Curacaví", "Curaco de Vélez", "Curicó", "Estación Central",
  "Futaleufú", "Hualañé", "La Unión", "Licantén", "Longaví", "Los Álamos", "Los Ángeles", "Máfil", "Machalí",
  "María Elena", "María Pinto", "Ñiquén", "O'Higgins", "Ollagüe", "Olmué", "Peñalolén", "Pitrufquén", "Pucón",
  "Puchuncaví", "Puqueldón", "Purén", "Queilén", "Quellón", "Quillón", "Quilpué", "Ránquil", "Requínoa",
  "Río Claro", "Río Hurtado", "Río Ibáñez", "Río Negro", "Río Verde", "San Fabián", "San Joaquín",
  "San José de Maipo", "San Ramón", "Santa Bárbara", "Santa María", "Toltén", "Tomé", "Traiguén", "Vilcún",
];
const bare = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/'/g, " ");
const BY_BARE = new Map(SPELT.map((s) => [bare(s), s]));

export function comunaName(name: string): string {
  return BY_BARE.get(bare(name)) ?? name;
}
