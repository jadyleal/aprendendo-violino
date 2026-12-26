/** Passo a passo para abrir o endereço seguro no celular, onde o microfone funciona. */
export function ComoGravar({ endereco, botao = "Gravar" }: { endereco: string; botao?: string }) {
  const { host, hostname } = new URL(endereco);
  return (
    <div className="como-gravar">
      <p>
        O navegador do celular só libera o microfone em endereço seguro (https). O aplicativo tem um, com
        certificado feito pelo seu computador. Como nenhuma empresa assinou esse certificado, o Chrome mostra um aviso.
      </p>
      <ol>
        <li>Toque em <strong>Abrir endereço seguro</strong>.</li>
        <li>No aviso “Sua conexão não é particular”, toque em <strong>Avançado</strong>.</li>
        <li>Confira se o endereço é <strong>{hostname}</strong> e toque em <strong>Ir para {hostname} (não seguro)</strong>.</li>
        <li>Se pedir, digite o PIN. Depois toque em <strong>{botao}</strong> e permita o microfone.</li>
      </ol>
      <a className="botao" href={endereco}>Abrir endereço seguro</a>
      <p className="suave">
        Aceite esse aviso só para {host}, na sua rede de casa. Em qualquer outro site, ele é um alerta de verdade.
        O som continua sendo analisado no celular e não sai dele.
      </p>
    </div>
  );
}
