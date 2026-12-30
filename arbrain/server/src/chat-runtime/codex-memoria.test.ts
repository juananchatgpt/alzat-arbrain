import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { bloqueTurnoCodex, contextoTurnoCodex, memoriaArranqueCodex } from './codex-memoria.js'

const raiz = mkdtempSync(join(tmpdir(), 'arbrain-codex-memoria-'))
afterAll(() => rmSync(raiz, { recursive: true, force: true }))
mkdirSync(join(raiz, '.claude', 'memory', 'project'), { recursive: true })

describe('memoriaArranqueCodex: lo que CLAUDE.md importa con @, para Codex', () => {
  it('trae personalidad, memoria y retrato con su fuente; los opcionales que faltan no avisan', () => {
    writeFileSync(join(raiz, '.claude', 'memory', 'PERSONALIDAD.md'), 'Eres Levy.')
    writeFileSync(join(raiz, '.claude', 'memory', 'MEMORY.md'), 'Te llamas Levy.')
    writeFileSync(join(raiz, '.claude', 'memory', 'RETRATO.md'), 'Persona de prueba.')
    const m = memoriaArranqueCodex(raiz)!
    expect(m).toContain('Fuente: .claude/memory/PERSONALIDAD.md\nEres Levy.')
    expect(m).toContain('Fuente: .claude/memory/RETRATO.md')
    expect(m).not.toContain('ATENCIÓN')
    expect(m.indexOf('PERSONALIDAD')).toBeLessThan(m.indexOf('MEMORY.md\n'))
  })
  it('un archivo que se pasa del techo no se corta a escondidas: avisa que lo abra', () => {
    writeFileSync(join(raiz, '.claude', 'memory', 'project', 'mi-camino.md'), 'x'.repeat(7000))
    const m = memoriaArranqueCodex(raiz)!
    expect(m).toContain('ATENCIÓN AL CONTEXTO')
    expect(m).toContain('mi-camino.md es demasiado largo')
    expect(m).not.toContain('x'.repeat(7000))
  })
})

describe('contextoTurnoCodex: el gancho de memoria de Claude, por turno', () => {
  it('sin gancho no inventa nada', async () => {
    expect(await contextoTurnoCodex(raiz, 'hola')).toBeUndefined()
  })
  it('con los ganchos alterados no los corre', async () => {
    mkdirSync(join(raiz, '.claude', 'hooks'), { recursive: true })
    writeFileSync(join(raiz, '.claude', 'hooks', 'py.sh'), `echo '{"hookSpecificOutput":{"additionalContext":"agenda"}}'\n`)
    expect(await contextoTurnoCodex(raiz, 'hola', 6000, () => true)).toBe('agenda')
    expect(await contextoTurnoCodex(raiz, 'hola', 6000, () => false)).toBeUndefined()
    expect(await contextoTurnoCodex(raiz, 'hola', 6000, () => { throw new Error('x') })).toBeUndefined()
  })
  it('el bloque dice que lo añade Arbrain, no la persona', () => {
    expect(bloqueTurnoCodex('agenda')).toMatch(/^<contexto_del_turno>\n.*no lo escribió la persona\.\nagenda\n<\/contexto_del_turno>$/s)
  })
})
