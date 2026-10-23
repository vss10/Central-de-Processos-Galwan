// Limite de tentativas de login, guardado no banco (vale depois de reiniciar o servidor).
//
// - E-mail no mesmo IP: 6 em 15 minutos. É a defesa do dia a dia contra adivinhar a senha.
// - E-mail, de qualquer IP: 50. Segura um ataque espalhado em muitos IPs sem deixar que um
//   terceiro trave a conta de alguém com meia dúzia de tentativas.
// - IP: 30. Impede testar uma senha comum em muitos e-mails.
//
// A tentativa é contada ANTES de conferir a senha, numa soma feita pelo banco: requisições em
// paralelo não passam todas pelo limite enquanto a primeira ainda calcula o bcrypt. O login
// certo desconta a tentativa do IP e zera as do e-mail.
import { Prisma } from "@prisma/client";
import { db } from "./db";

export const JANELA_MS = 15 * 60 * 1000;
export const LIMITES = { contaNoIp: 6, conta: 50, ip: 30, trocaDeSenha: 6 } as const;

// O IP de quem fez a requisição. Na VPS o app só é alcançado pelo Apache, que ACRESCENTA ao
// X-Forwarded-For o endereço de quem falou com ele: o último item é o confiável. Os anteriores
// vêm de quem chamou e podem ser inventados para fugir do limite por IP. Se um dia a Cloudflare
// entrar como proxy (nuvem laranja), o último item vira o dela e isto precisa ler o
// CF-Connecting-IP.
export function ipDoCliente(encaminhado: string | null, real: string | null) {
  const ultimo = encaminhado?.split(",").map((p) => p.trim()).filter(Boolean).pop();
  return ultimo || real?.trim() || null;
}

// Em IPv6 cada pessoa costuma ter um bloco /64 inteiro: conta o bloco, não o endereço.
export function chaveDoIp(ip: string) {
  const semZona = ip.split("%")[0];
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(semZona);
  if (v4) return v4[1];
  if (!semZona.includes(":")) return semZona;
  const [inicio, fim = ""] = semZona.split("::");
  const antes = inicio ? inicio.split(":") : [];
  const depois = semZona.includes("::") && fim ? fim.split(":") : [];
  const grupos = semZona.includes("::") ? [...antes, ...Array(Math.max(0, 8 - antes.length - depois.length)).fill("0"), ...depois] : antes;
  return `${grupos.slice(0, 4).map((g) => (parseInt(g || "0", 16) || 0).toString(16)).join(":")}::/64`;
}

export function chavesDoLogin(email: string, ip: string | null) {
  const doIp = ip ? chaveDoIp(ip) : "sem-ip";
  return [
    { chave: `conta-ip:${email}|${doIp}`, limite: LIMITES.contaNoIp },
    { chave: `conta:${email}`, limite: LIMITES.conta },
    ...(ip ? [{ chave: `ip:${doIp}`, limite: LIMITES.ip }] : []),
  ];
}

// Soma uma tentativa e devolve o total da janela. A janela vencida recomeça do zero.
async function contar(chave: string, agora: Date): Promise<number> {
  await db.tentativaLogin.updateMany({
    where: { chave, desde: { lt: new Date(agora.getTime() - JANELA_MS) } },
    data: { tentativas: 0, desde: agora },
  });
  for (let tentativa = 0; ; tentativa++) {
    try {
      const r = await db.tentativaLogin.upsert({
        where: { chave },
        create: { chave, tentativas: 1, desde: agora },
        update: { tentativas: { increment: 1 } },
      });
      return r.tentativas;
    } catch (erro) {
      // Duas primeiras tentativas ao mesmo tempo: a segunda encontra a linha recém-criada e soma.
      const duplicada = erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002";
      if (!duplicada || tentativa >= 3) throw erro;
    }
  }
}

// Conta a tentativa em todas as chaves e diz se alguma passou do limite.
async function contarTodas(chaves: { chave: string; limite: number }[]) {
  const agora = new Date();
  let bloqueado = false;
  for (const { chave, limite } of chaves) {
    if ((await contar(chave, agora)) > limite) bloqueado = true;
  }
  return bloqueado;
}

export const registrarTentativaDeLogin = (email: string, ip: string | null) => contarTodas(chavesDoLogin(email, ip));

export async function liberarLogin(email: string, ip: string | null) {
  const [contaNoIp, conta, doIp] = chavesDoLogin(email, ip);
  await db.tentativaLogin.deleteMany({ where: { chave: { in: [contaNoIp.chave, conta.chave] } } });
  if (doIp) await db.tentativaLogin.updateMany({ where: { chave: doIp.chave, tentativas: { gt: 0 } }, data: { tentativas: { decrement: 1 } } });
}

// A troca de senha confere a senha atual: quem pegar uma sessão aberta não pode testar senhas
// à vontade por ela.
const chaveDaTroca = (usuarioId: string) => `troca-senha:${usuarioId}`;

export const registrarTentativaDeTroca = (usuarioId: string) =>
  contarTodas([{ chave: chaveDaTroca(usuarioId), limite: LIMITES.trocaDeSenha }]);

export async function liberarTroca(usuarioId: string) {
  await db.tentativaLogin.deleteMany({ where: { chave: chaveDaTroca(usuarioId) } });
}

export async function apagarTentativasVencidas() {
  const { count } = await db.tentativaLogin.deleteMany({ where: { desde: { lt: new Date(Date.now() - JANELA_MS) } } });
  return count;
}
