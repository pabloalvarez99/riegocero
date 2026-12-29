// Finding a comuna by typing: three letters are enough, with or without accents.

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/** Indexes of the names that hold what was typed, those where a word starts with it first. */
export function findNames(names: string[], typed: string, most = 8): number[] {
  const wanted = plain(typed);
  if (wanted.length < 3) return [];
  const found = names.flatMap((name, i) => {
    const n = plain(name);
    if (!n.includes(wanted)) return [];
    return [{ i, rank: n.startsWith(wanted) ? 0 : n.includes(` ${wanted}`) ? 1 : 2 }];
  });
  return found.sort((a, b) => a.rank - b.rank || a.i - b.i).slice(0, most).map((f) => f.i);
}
