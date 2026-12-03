import { assert, test } from 'orca/testing'
import { busySnapshot } from '../fixtures'
import { MAX_NAME_CHARS, MAX_PROMPT_CHARS } from '../protocol'
import { agentOptions, buildCreateInput, defaultAgent, emptyForm, hostLabel, NO_AGENT, resolveAgent, afterCreate } from './form'

const launchable = busySnapshot.launchableAgents

test('Agent defaults to Codex when it is launchable, whatever its position', () => {
  assert.equal(defaultAgent(launchable), 'codex')
  assert.equal(defaultAgent([{ id: 'codex', label: 'Codex' }, { id: 'claude', label: 'Claude' }]), 'codex')
})

test('without Codex the first launchable agent is the default; with none, no agent', () => {
  assert.equal(defaultAgent([{ id: 'claude', label: 'Claude' }, { id: 'gemini', label: 'Gemini' }]), 'claude')
  assert.equal(defaultAgent([]), '')
})

test('"No agent" stays selectable and comes first', () => {
  const options = agentOptions(launchable)
  assert.deepEqual(options[0], { value: NO_AGENT, label: 'No agent' })
  assert.deepEqual(
    options.map((o) => o.value),
    [NO_AGENT, 'claude', 'codex']
  )
})

test('a chosen agent that is no longer launchable resolves to no agent', () => {
  assert.equal(resolveAgent('codex', launchable), 'codex')
  assert.equal(resolveAgent('aider', launchable), '')
  assert.equal(resolveAgent('', launchable), '')
})

test('the empty form starts with the defaults: Open when created on, the rest off', () => {
  assert.deepEqual(emptyForm(launchable), {
    name: '',
    agent: 'codex',
    prompt: '',
    skipSetup: false,
    open: true,
    createMore: false
  })
})

test('Create sends the project, the defaults and never a base branch', () => {
  const input = buildCreateInput('p1', { ...emptyForm([]), agent: '' })
  assert.deepEqual(input, { projectId: 'p1', skipSetup: false, open: true })
  assert.equal('baseBranch' in buildCreateInput('p1', emptyForm(launchable)), false)
})

test('Create sends the trimmed name, agent, trimmed prompt and the advanced options', () => {
  const input = buildCreateInput('p1', {
    name: '  fix login ',
    agent: 'codex',
    prompt: ' fix it ',
    skipSetup: true,
    open: false,
    createMore: false
  })
  assert.deepEqual(input, { projectId: 'p1', name: 'fix login', agent: 'codex', prompt: 'fix it', skipSetup: true, open: false })
})

test('a prompt without an agent is dropped, and a blank prompt is not sent', () => {
  assert.deepEqual(buildCreateInput('p1', { ...emptyForm([]), agent: '', prompt: 'lost' }), { projectId: 'p1', skipSetup: false, open: true })
  assert.deepEqual(buildCreateInput('p1', { ...emptyForm(launchable), prompt: '   ' }), {
    projectId: 'p1',
    agent: 'codex',
    skipSetup: false,
    open: true
  })
})

test('Create more keeps every field but the name; otherwise the form closes', () => {
  const form = { name: 'one', agent: 'claude', prompt: 'p', skipSetup: true, open: false, createMore: true }
  assert.deepEqual(afterCreate(form), { keepOpen: true, form: { ...form, name: '' } })
  assert.deepEqual(afterCreate({ ...form, createMore: false }), { keepOpen: false, form: { ...form, createMore: false } })
})

test('Run on says Local for this machine, else the host id', () => {
  assert.equal(hostLabel(null), 'Local')
  assert.equal(hostLabel('local'), 'Local')
  assert.equal(hostLabel('ssh:build-box'), 'ssh:build-box')
})

test('field limits come from the protocol', () => {
  assert.equal(MAX_NAME_CHARS, 120)
  assert.equal(MAX_PROMPT_CHARS, 4000)
})
