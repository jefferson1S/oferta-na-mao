// Sobe o Piloto Automatico junto com o servidor (npm run dev, npm start ou npm run tudo).
// Para testar a interface sem coleta ou envio automatico, use PEGA_PAUSAR_AUTOMACAO=1.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.PEGA_PAUSAR_AUTOMACAO !== "1") {
    await import("./instrumentation-node");
  }
}
