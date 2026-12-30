/**
 * ALZAT (21 dic 2026): ChatGPT (Codex) con el mismo contexto que Claude.
 *
 * Claude recibe al abrir la conversación lo que CLAUDE.md importa con `@` (personalidad, MEMORY, retrato, meta y camino)
 * y en cada mensaje el gancho `memory-recall` (lo que tu mensaje toca del índice y la agenda de now.md). Codex lee
 * CLAUDE.md como su AGENTS.md pero no sigue los `@`, y la guardia apaga sus ganchos (`features.hooks`): contestaba sin
 * saber la hora, la agenda ni la meta. Aquí Arbrain le pasa lo mismo:
 *   · al abrir el hilo: los archivos que importa CLAUDE.md (mismos techos que `.claude/hooks/codex-context.py`);
 *   · en cada turno: la salida del MISMO gancho de Claude (`py.sh memory-recall`), que ya incluye la agenda.
 * En la edición cliente el gancho solo corre si sigue siendo el aceptado (`verificarHooksProyecto`), igual que en Claude.
 * Solo para ChatGPT: la memoria no viaja a los demás proveedores que corren sobre Codex.
 * Solo lee archivos; si algo falla, el turno sigue sin ese contexto (nunca lo bloquea).
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { verificarHooksProyecto } from '../cliente/hooks-proyecto.js'
import { esEdicionCliente } from '../edicion.js'

/** [ruta relativa al cerebro, techo de caracteres, opcional]. now.md no va aquí: llega fresca en cada turno. */
const ARRANQUE: ReadonlyArray<readonly [string, number, boolean]> = [
  ['.claude/memory/PERSONALIDAD.md', 9000, true],
  ['.claude/memory/MEMORY.md', 8000, false],
  ['.claude/memory/RETRATO.md', 8000, true],
  ['.claude/memory/project/meta-90-dias.md', 6000, true],
  ['.claude/memory/project/mi-camino.md', 6000, true],
]

/** `developerInstructions` del hilo nuevo: la memoria de arranque, como la recibe Claude. */
export function memoriaArranqueCodex(raiz: string): string | undefined {
  const partes: string[] = []
  const avisos: string[] = []
  for (const [rel, techo, opcional] of ARRANQUE) {
    const ruta = join(raiz, rel)
    if (!existsSync(ruta)) { if (!opcional) avisos.push(`No existe ${rel}.`); continue }
    try {
      const texto = readFileSync(ruta, 'utf8')
      if (!texto.trim()) continue
      if (texto.length > techo) { avisos.push(`${rel} es demasiado largo para cargarlo: ábrelo con tus herramientas antes de responder.`); continue }
      partes.push(`\nFuente: ${rel}\n${texto}`)
    } catch { avisos.push(`No se pudo leer ${rel}.`) }
  }
  if (!partes.length && !avisos.length) return undefined
  const cabecera = 'Memoria compartida del cerebro: lo mismo que CLAUDE.md (tu AGENTS.md) importa con @ y que tú no sigues. ' +
    'Fuente única: CLAUDE.md + .claude/. El índice apunta: abre el archivo de detalle antes de opinar. ' +
    'En cada mensaje te llega además un bloque <contexto_del_turno> con la agenda (now.md) y lo que el mensaje toca de la memoria; lo añade Arbrain, no la persona.'
  return [cabecera, ...(avisos.length ? ['ATENCIÓN AL CONTEXTO:', ...avisos] : []), ...partes].join('\n')
}

/** El `sh` que corre los ganchos: el del PATH o, en Windows, el de Git (Claude Code usa ese mismo). */
function shDisponible(): string {
  if (process.platform !== 'win32') return 'sh'
  for (const p of ['C:\\Program Files\\Git\\bin\\sh.exe', 'C:\\Program Files\\Git\\usr\\bin\\sh.exe']) if (existsSync(p)) return p
  return 'sh'
}

const ganchosIntactos = () => !esEdicionCliente() || verificarHooksProyecto().ok

/** Salida del gancho `memory-recall` para este mensaje (recall + agenda). Undefined si no hay o si falla. */
export function contextoTurnoCodex(raiz: string, mensaje: string, esperaMs = 6000, intactos: () => boolean = ganchosIntactos): Promise<string | undefined> {
  const gancho = join(raiz, '.claude', 'hooks', 'py.sh')
  if (!existsSync(gancho)) return Promise.resolve(undefined)
  try { if (!intactos()) return Promise.resolve(undefined) } catch { return Promise.resolve(undefined) }
  return new Promise(resolve => {
    let salida = ''
    let listo = false
    const fin = (v: string | undefined) => { if (!listo) { listo = true; clearTimeout(reloj); resolve(v) } }
    let hijo: ReturnType<typeof spawn>
    try {
      hijo = spawn(shDisponible(), [gancho, 'memory-recall'], { cwd: raiz, env: { ...process.env, CLAUDE_PROJECT_DIR: raiz }, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    } catch { resolve(undefined); return }
    const reloj = setTimeout(() => { hijo.kill(); fin(undefined) }, esperaMs)
    hijo.on('error', () => fin(undefined))
    hijo.stdout?.on('data', d => { salida += d })
    hijo.on('close', () => {
      try {
        const ctx = (JSON.parse(salida) as { hookSpecificOutput?: { additionalContext?: unknown } }).hookSpecificOutput?.additionalContext
        fin(typeof ctx === 'string' && ctx.trim() ? ctx : undefined)
      } catch { fin(undefined) }
    })
    hijo.stdin?.on('error', () => { /* el gancho puede cerrar antes */ })
    hijo.stdin?.end(JSON.stringify({ prompt: mensaje }))
  })
}

/** El bloque que precede al mensaje de la persona en el turno de Codex. */
export const bloqueTurnoCodex = (ctx: string) =>
  `<contexto_del_turno>\nLo añade Arbrain en cada mensaje (como el gancho de memoria de Claude); no lo escribió la persona.\n${ctx}\n</contexto_del_turno>`
