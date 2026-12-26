import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useTelaLigada } from "./useTelaLigada";

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "wakeLock");
});
function Tela({ ligada }: { ligada: boolean }) {
  useTelaLigada(ligada);
  return null;
}
function simular() {
  const release = vi.fn(async () => undefined);
  const request = vi.fn(async () => ({ release }));
  Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
  return { release, request };
}

test("mantém a tela ligada só enquanto toca", async () => {
  const { release, request } = simular();
  const { rerender } = render(<Tela ligada={false} />);
  expect(request).not.toHaveBeenCalled();
  rerender(<Tela ligada />);
  await Promise.resolve();
  await Promise.resolve();
  expect(release).not.toHaveBeenCalled();
  rerender(<Tela ligada={false} />);
  await waitFor(() => expect(release).toHaveBeenCalledOnce());
  expect(request).toHaveBeenCalledOnce();
});

test("parar antes de o navegador responder também solta; sem suporte, nada acontece", async () => {
  const { release } = simular();
  const { rerender } = render(<Tela ligada />);
  rerender(<Tela ligada={false} />);
  await waitFor(() => expect(release).toHaveBeenCalledOnce());
  Reflect.deleteProperty(navigator, "wakeLock");
  rerender(<Tela ligada />);
});
