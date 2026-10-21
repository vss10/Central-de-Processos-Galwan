// Limite de tentativas de login, guardado no banco (vale depois de reiniciar o servidor e
// entre várias instâncias). Conta por e-mail (protege uma conta) e por IP (impede testar
// uma senha comum em muitos e-mails).
import { db } from "./db";

export const JANELA_MS = 15 * 60 * 1000;
export const LIMITES = { email: 6, ip: 30 } as const;

type Registro = { tentativas: number; desde: Date } | null;

// Puro: a janela expirada conta como zerada.
export function bloqueado(registro: Registro, limite: number, agora: number) {
  return !!registro && agora - registro.desde.getTime() < JANELA_MS && registro.tentativas >= limite;
}

export function proximoRegistro(registro: Registro, agora: number) {
  if (!registro || agora - registro.desde.getTime() >= JANELA_MS) return { tentativas: 1, desde: new Date(agora) };
  return { tentativas: registro.tentativas + 1, desde: registro.desde };
}

const chaves = (email: string, ip: string | null) => [
  { chave: `email:${email}`, limite: LIMITES.email },
  ...(ip ? [{ chave: `ip:${ip}`, limite: LIMITES.ip }] : []),
];

export async function estaBloqueado(email: string, ip: string | null) {
  const agora = Date.now();
  const lista = chaves(email, ip);
  const registros = await db.tentativaLogin.findMany({ where: { chave: { in: lista.map((c) => c.chave) } } });
  return lista.some((c) => bloqueado(registros.find((r) => r.chave === c.chave) ?? null, c.limite, agora));
}

export async function registrarFalha(email: string, ip: string | null) {
  const agora = Date.now();
  for (const { chave } of chaves(email, ip)) {
    const atual = await db.tentativaLogin.findUnique({ where: { chave } });
    const dados = proximoRegistro(atual, agora);
    await db.tentativaLogin.upsert({ where: { chave }, create: { chave, ...dados }, update: dados });
  }
}

// Login certo zera o contador do e-mail (o do IP expira sozinho).
export async function limparFalhas(email: string) {
  await db.tentativaLogin.deleteMany({ where: { chave: `email:${email}` } });
}

export async function apagarTentativasVencidas() {
  const { count } = await db.tentativaLogin.deleteMany({ where: { desde: { lt: new Date(Date.now() - JANELA_MS) } } });
  return count;
}
