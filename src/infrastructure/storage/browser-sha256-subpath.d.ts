/**
 * Tipos do subpath ESM puro de js-sha256 (o pacote só tipa o entry ".").
 * O subpath é importado explicitamente pelo adapter browser: a condição "node"
 * do entry principal trocaria a implementação por node:crypto, e o adapter
 * precisa do MESMO código puro JS em Node (testes diferenciais) e no browser.
 */
declare module "js-sha256/build/sha256.min.mjs" {
  export function sha256(message: string | number[] | ArrayBuffer | ArrayBufferView): string;
}
