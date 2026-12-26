import { type FormEvent, useState } from "react";
import { Vitrine } from "../universo/Vitrine";
import { useCenario } from "../universo/cenario";
import { type EstadoAcesso, informarPin } from "../api";

export function EntradaPin({ aoLiberar }: { aoLiberar: (estado: EstadoAcesso) => void }) {
  const [pin, setPin] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useCenario({ tipo: "portal", folhas: 1, lendo: enviando });

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      aoLiberar(await informarPin(pin));
    } catch (e) {
      setErro((e as Error).message);
      setPin("");
      setEnviando(false);
    }
  }

  return (
    <div className="entrada">
      <Vitrine className="portal" />
      <form className="pin" onSubmit={enviar}>
        <h1>Digite o PIN</h1>
        <p>Ele aparece na biblioteca aberta no computador.</p>
        <label htmlFor="pin">PIN de 6 dígitos</label>
        <input
          id="pin"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          aria-describedby={erro ? "erro-pin" : undefined}
          aria-invalid={erro !== null}
        />
        {erro && <p id="erro-pin" className="erro" role="alert">{erro}</p>}
        <button type="submit" disabled={pin.length !== 6 || enviando}>Entrar</button>
      </form>
    </div>
  );
}
