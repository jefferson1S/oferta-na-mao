import { getDbV3 } from "./db-v3";
import { gerarId } from "./db";
import { persistirAnunciosCanalML } from "./cupons-canal-ml";
export function registrarAnunciosCanalML(texto: string, data: string, canal: string, agora = Date.now()): number {
  return persistirAnunciosCanalML(getDbV3(), gerarId, texto, data, canal, agora);
}
