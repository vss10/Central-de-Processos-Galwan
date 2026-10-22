// Leitura de arquivos .zip para a importação de processos, só com o zlib do Node.
// Cobre o que os compactadores comuns geram (Windows, 7-Zip, Python, macOS): arquivos guardados
// sem compressão ou com deflate. Zip64, senha e outros métodos são recusados com uma mensagem
// clara; os limites da Central ficam muito abaixo dos 4 GB que exigiriam Zip64.
import { crc32, inflateRawSync } from "node:zlib";

export class ErroZip extends Error {}

export type LimitesZip = { arquivos: number; total: number; porArquivo: number };

const FIM = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MARCA_ZIP64 = 0xffffffff;

const mb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;
const corrompido = (nome?: string) =>
  new ErroZip(nome ? `"${nome}" está corrompido dentro do .zip. Compacte de novo.` : "O .zip está corrompido. Compacte de novo.");

// Lixo que o macOS e o Windows põem nos .zip e que não faz parte do processo.
const ignorado = (nome: string) => /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i.test(nome);

export function lerZip(dados: Buffer, limites: LimitesZip): Map<string, Buffer> {
  const fim = acharFim(dados);
  const quantidade = dados.readUInt16LE(fim + 10);
  const tamanhoCentral = dados.readUInt32LE(fim + 12);
  let pos = dados.readUInt32LE(fim + 16);
  if (quantidade === 0xffff || pos === MARCA_ZIP64) {
    throw new ErroZip("O .zip está no formato Zip64, que a Central não lê. Compacte de novo com menos arquivos.");
  }
  if (quantidade > limites.arquivos) throw new ErroZip(`O .zip tem ${quantidade} arquivos; o limite é ${limites.arquivos}.`);
  if (pos + tamanhoCentral > fim) throw corrompido();

  const arquivos = new Map<string, Buffer>();
  let total = 0;
  for (let i = 0; i < quantidade; i++) {
    if (pos + 46 > fim || dados.readUInt32LE(pos) !== CENTRAL) throw corrompido();
    const flags = dados.readUInt16LE(pos + 8);
    const metodo = dados.readUInt16LE(pos + 10);
    const crc = dados.readUInt32LE(pos + 16);
    const compactado = dados.readUInt32LE(pos + 20);
    const tamanho = dados.readUInt32LE(pos + 24);
    const tamanhoNome = dados.readUInt16LE(pos + 28);
    const proximo = pos + 46 + tamanhoNome + dados.readUInt16LE(pos + 30) + dados.readUInt16LE(pos + 32);
    const local = dados.readUInt32LE(pos + 42);
    const bytesNome = dados.subarray(pos + 46, pos + 46 + tamanhoNome);
    pos = proximo;

    // Bit 11 marca nome em UTF-8. Sem ele o padrão é CP437; acentos de compactadores antigos
    // podem vir trocados, e por isso a importação também procura o arquivo sem acento.
    const nome = (flags & 0x800 ? bytesNome.toString("utf8") : bytesNome.toString("latin1")).replace(/\\/g, "/");
    if (nome.endsWith("/") || ignorado(nome)) continue;
    if (flags & 0x1) throw new ErroZip(`"${nome}" está protegido por senha. Compacte de novo sem senha.`);
    if (compactado === MARCA_ZIP64 || tamanho === MARCA_ZIP64 || local === MARCA_ZIP64) {
      throw new ErroZip("O .zip está no formato Zip64, que a Central não lê. Compacte de novo com arquivos menores.");
    }
    if (tamanho > limites.porArquivo) {
      throw new ErroZip(`"${nome}" tem ${mb(tamanho)}; o limite por arquivo é ${mb(limites.porArquivo)}.`);
    }
    total += tamanho;
    if (total > limites.total) throw new ErroZip(`Os arquivos do .zip somam mais de ${mb(limites.total)} descompactados.`);

    if (local + 30 > dados.length || dados.readUInt32LE(local) !== LOCAL) throw corrompido(nome);
    const inicio = local + 30 + dados.readUInt16LE(local + 26) + dados.readUInt16LE(local + 28);
    const bruto = dados.subarray(inicio, inicio + compactado);
    if (bruto.length < compactado) throw corrompido(nome);

    let conteudo: Buffer;
    if (metodo === 0) {
      conteudo = Buffer.from(bruto);
    } else if (metodo === 8) {
      // O teto de saída é o tamanho declarado: um .zip que mente o tamanho não estoura a memória.
      try {
        conteudo = inflateRawSync(bruto, { maxOutputLength: Math.max(tamanho, 1) });
      } catch {
        throw corrompido(nome);
      }
    } else {
      throw new ErroZip(`"${nome}" usa um tipo de compressão que a Central não lê. Compacte de novo com a opção padrão.`);
    }
    if (conteudo.length !== tamanho || crc32(conteudo) >>> 0 !== crc) throw corrompido(nome);
    arquivos.set(nome, conteudo);
  }
  return arquivos;
}

function acharFim(dados: Buffer) {
  // O registro final tem 22 bytes, seguidos de um comentário de até 64 KB.
  const limite = Math.max(0, dados.length - 22 - 0xffff);
  for (let i = dados.length - 22; i >= limite; i--) {
    if (dados.readUInt32LE(i) === FIM) return i;
  }
  throw new ErroZip("O arquivo não é um .zip válido.");
}
