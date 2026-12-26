import type { ReactNode } from "react";

const traco = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);
const ITENS = [
  { destino: "/", nome: "Biblioteca", icone: traco(<><circle cx="12" cy="12" r="5" /><path d="M7.6 14.6C4 17 2.2 18.8 2.7 19.6c.9 1.5 6.400-1 12.200-4.500S23.200 7.500 22.300 6c-.5-.8-3 0-6.300 1.700" /></>) },
  { destino: "/importar", nome: "Importar", icone: traco(<><path d="M4 8h3l1.500-2.500h7L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.500" /></>) },
  { destino: "/nova", nome: "Criar", icone: traco(<><circle cx="8" cy="18" r="3" /><path d="M11 18V5l7-1.500V8M18 13v6M15 16h6" /></>) },
  { destino: "/afinador", nome: "Afinar", icone: traco(<><path d="M8 3v7a4 4 0 0 0 8 0V3M12 14v7" /><path d="M3.5 5.500v4M20.500 5.500v4" /></>) },
  { destino: "/teoria", nome: "Teoria", icone: traco(<><path d="M5 18l5-10 5 6 4-9" /><circle cx="5" cy="18" r="1.600" /><circle cx="10" cy="8" r="1.600" /><circle cx="15" cy="14" r="1.600" /><circle cx="19" cy="5" r="1.600" /></>) },
  { destino: "/progresso", nome: "Progresso", icone: traco(<path d="M4 20V13M10 20V9M16 20v-6M22 20V4" />) },
];

export function MenuNave({ rota }: { rota: string }) {
  return (
    <nav className="nave" aria-label="Principal">
      {ITENS.map(({ destino, nome, icone }) => (
        <a key={destino} href={`#${destino}`} aria-current={
          (destino === "/" ? rota === "/" : rota.startsWith(destino)) ? "page" : undefined
        }>{icone}<span>{nome}</span></a>
      ))}
    </nav>
  );
}
