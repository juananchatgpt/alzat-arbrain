/** ALZAT: la memoria llega a ChatGPT en el turno de verdad (runCodexStream) y no viaja a los demás motores. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const f = vi.hoisted(() => ({ request: vi.fn(), execute: vi.fn(), contexto: vi.fn(), arranque: vi.fn() }))
vi.mock('./codex-pool.js', () => ({ CodexRuntimePool: class {
  validateSelection = async () => ({ value: 'gpt-6-astra' })
  connection = async () => ({ request: f.request, respond: () => true, reject: () => {}, onNotification: () => () => {} })
} }))
vi.mock('./codex-turn.js', () => ({ executeCodexTurn: (...args: unknown[]) => { f.execute(...args); return (async function* () {
  yield { type: 'started', threadId: 'hilo', turnId: 'turno' }
  yield { type: 'update', update: { type: 'terminal', status: 'completed', error: null } }
})() } }))
vi.mock('../ops-logger.js', () => ({ opsLogger: { log: vi.fn() } }))
vi.mock('./codex-memoria.js', () => ({ contextoTurnoCodex: f.contexto, memoriaArranqueCodex: f.arranque, bloqueTurnoCodex: (s: string) => `<ctx>${s}</ctx>` }))
import { runCodexStream } from '../codex-agent.js'

const correr = async (hilo?: string, cuenta?: string) => {
  const eventos = []
  for await (const e of runCodexStream('hola', hilo, undefined, undefined, 'web', [], { model: null, effort: null, fast: false, ultracode: false }, cuenta)) eventos.push(e)
  return eventos
}
const entrada = () => (f.execute.mock.calls[0][1] as { input: unknown[] }).input
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('ARBRAIN_EDICION', 'cliente'); vi.stubEnv('ARBRAIN_MOTOR_API', '1')
  f.request.mockResolvedValue({ thread: { id: 'hilo', status: { type: 'idle' } }, model: 'gpt-6-astra' })
  f.contexto.mockResolvedValue('agenda'); f.arranque.mockReturnValue('su memoria')
})
afterEach(() => { vi.unstubAllEnvs() })

it('conversación nueva: abre con la memoria y el mensaje lleva delante la agenda', async () => {
  expect((await correr()).at(-1)).toMatchObject({ type: 'result', terminalReason: 'completed' })
  expect(f.request).toHaveBeenCalledWith('thread/start', expect.objectContaining({ developerInstructions: 'su memoria' }))
  expect(entrada()).toEqual([{ type: 'text', text: '<ctx>agenda</ctx>' }, { type: 'text', text: 'hola' }])
})
it('conversación que sigue: solo la agenda del turno', async () => {
  await correr('hilo')
  expect(f.request).toHaveBeenCalledWith('thread/resume', expect.not.objectContaining({ developerInstructions: expect.anything() }))
  expect(entrada()).toHaveLength(2)
})
it('sin contexto, el mensaje sale igual', async () => {
  f.contexto.mockResolvedValue(undefined)
  await correr('hilo')
  expect(entrada()).toEqual([{ type: 'text', text: 'hola' }])
})
it('otro motor (OpenRouter) no recibe la memoria', async () => {
  await correr(undefined, 'deepseek')
  expect(f.request).toHaveBeenCalledWith('thread/start', expect.objectContaining({ modelProvider: 'openrouter' }))
  expect(f.contexto).not.toHaveBeenCalled(); expect(f.arranque).not.toHaveBeenCalled()
  expect(entrada()).toEqual([{ type: 'text', text: 'hola' }])
})
