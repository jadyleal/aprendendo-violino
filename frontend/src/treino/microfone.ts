/** Liga o microfone ao mesmo relógio de áudio do treino. O som não sai do aparelho. */

const TAMANHO = 512;
/** Roda na linha de áudio do navegador: junta blocos e os entrega com a hora certa. */
const CAPTURA = `
registerProcessor("captura", class extends AudioWorkletProcessor {
  constructor() { super(); this.x = new Float32Array(${TAMANHO}); this.n = 0; this.t = 0; }
  process([entrada]) {
    const canal = entrada[0];
    if (!canal) return true;
    for (let i = 0; i < canal.length; i++) {
      if (this.n === 0) this.t = currentTime + i / sampleRate;
      this.x[this.n++] = canal[i];
      if (this.n === ${TAMANHO}) { this.port.postMessage({ x: this.x.slice(), t: this.t }); this.n = 0; }
    }
    return true;
  }
});`;

/** Erro com texto pronto para a tela. */
export class ErroMicrofone extends Error {}

export interface Microfone {
  /** Atraso de entrada que o navegador informa, em segundos. */
  latencia: number;
  fechar(): void;
}

/** Fora do endereço seguro (caso do celular na rede), o navegador nem oferece o microfone. */
export const microfoneDisponivel = () =>
  !!globalThis.navigator?.mediaDevices?.getUserMedia && "AudioWorkletNode" in globalThis;

function explicar(e: unknown): string {
  const nome = e instanceof Error ? e.name : "";
  if ((nome === "NotAllowedError" || nome === "SecurityError") && /Android/.test(navigator.userAgent))
    return "O microfone está bloqueado. Toque no ícone à esquerda do endereço, abra Permissões e libere o "
      + "Microfone. Se não aparecer, libere o microfone para o Chrome nas configurações do Android. Depois tente de novo.";
  if (nome === "NotAllowedError" || nome === "SecurityError")
    return "O microfone está bloqueado. Permita o microfone para este endereço no navegador e, no Windows, "
      + "em Configurações > Privacidade > Microfone. Depois tente de novo.";
  if (nome === "NotFoundError") return "Não encontrei nenhum microfone neste aparelho.";
  if (nome === "NotReadableError") return "O microfone está ocupado por outro programa ou não respondeu.";
  return "Não consegui ligar o microfone.";
}

export async function abrirMicrofone(
  ctx: AudioContext, aoReceber: (x: Float32Array, t: number) => void, aoPerder: () => void, corteHz = 150,
): Promise<Microfone> {
  let fluxo: MediaStream | null = null;
  const parar = () => fluxo?.getTracks().forEach((f) => f.stop());
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({
      // Os tratamentos de chamada de voz distorcem ou apagam o violino.
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
    const endereco = URL.createObjectURL(new Blob([CAPTURA], { type: "text/javascript" }));
    try {
      await ctx.audioWorklet.addModule(endereco).catch((e: unknown) => {
        // Registrar de novo no mesmo contexto falha, mas o módulo já está lá.
        if (!(e instanceof DOMException && e.name === "NotSupportedError")) throw e;
      });
    } finally {
      URL.revokeObjectURL(endereco);
    }
    const entrada = ctx.createMediaStreamSource(fluxo);
    // Tira ronco de rede elétrica e batidas na mesa. O corte de sempre fica abaixo do Sol3.
    const filtro = ctx.createBiquadFilter();
    filtro.type = "highpass";
    filtro.frequency.value = corteHz;
    const captura = new AudioWorkletNode(ctx, "captura", { channelCount: 1, channelCountMode: "explicit" });
    const mudo = ctx.createGain();
    mudo.gain.value = 0;
    captura.port.onmessage = ({ data }: MessageEvent<{ x: Float32Array; t: number }>) =>
      aoReceber(data.x, data.t);
    // Ligado à saída só para o navegador o manter ativo; nada é ouvido.
    entrada.connect(filtro).connect(captura).connect(mudo).connect(ctx.destination);
    const faixa = fluxo.getAudioTracks()[0]!;
    faixa.onended = aoPerder;
    return {
      latencia: (faixa.getSettings() as { latency?: number }).latency ?? 0,
      fechar() {
        faixa.onended = null;
        captura.port.onmessage = null;
        for (const no of [entrada, filtro, captura, mudo]) no.disconnect();
        parar();
      },
    };
  } catch (e) {
    parar();
    throw new ErroMicrofone(explicar(e));
  }
}
