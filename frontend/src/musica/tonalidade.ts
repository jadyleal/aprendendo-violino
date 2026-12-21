/** Tônicas no ciclo de quintas, de 7 bemóis a 7 sustenidos. */
const MAIORES = [
  "Dó♭", "Sol♭", "Ré♭", "Lá♭", "Mi♭", "Si♭", "Fá", "Dó",
  "Sol", "Ré", "Lá", "Mi", "Si", "Fá♯", "Dó♯",
];
const MENORES = [
  "Lá♭", "Mi♭", "Si♭", "Fá", "Dó", "Sol", "Ré", "Lá",
  "Mi", "Si", "Fá♯", "Dó♯", "Sol♯", "Ré♯", "Lá♯",
];

export function nomeTonalidade(quintas: number, modo: "maior" | "menor"): string {
  const tonica = (modo === "maior" ? MAIORES : MENORES)[quintas + 7];
  if (tonica === undefined) throw new RangeError(`Armadura inválida: ${quintas}`);
  return `${tonica} ${modo}`;
}
