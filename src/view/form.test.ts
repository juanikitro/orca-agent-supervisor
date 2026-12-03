import { assert, test } from 'orca/testing'
import { busySnapshot } from '../fixtures'
import { MAX_NAME_CHARS, MAX_PATH_CHARS, MAX_PROMPT_CHARS, projectPathProblem, type ProjectView } from '../protocol'
import { ADD_PROJECT, agentOptions, buildCreateInput, defaultAgent, emptyForm, hostLabel, NO_AGENT, pickProject, projectChoices, resolveAgent, afterCreate } from './form'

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

const project = (id: string, over: Partial<ProjectView> = {}): ProjectView => ({
  id,
  name: id.toUpperCase(),
  agents: [],
  counts: { attention: 0, working: 0, completed: 0 },
  workspaces: [],
  canCreateWorktree: true,
  hostId: 'local',
  ...over
})

test('the Project select offers only Git projects, in order, naming hosts other than this machine', () => {
  const projects = [project('p1'), project('f1', { canCreateWorktree: false }), project('p2', { hostId: 'ssh:box' })]
  assert.deepEqual(projectChoices(projects), [
    { value: 'p1', label: 'P1' },
    { value: 'p2', label: 'P2 (ssh:box)' }
  ])
})

test('the project that opened the form is preselected, also when it has no agents; else the first Git project', () => {
  const projects = [project('p1'), project('p2'), project('f1', { canCreateWorktree: false })]
  assert.equal(pickProject('p2', projects), 'p2')
  assert.equal(pickProject(null, projects), 'p1')
  assert.equal(pickProject('f1', projects), 'p1')
  assert.equal(pickProject('gone', projects), 'p1')
  assert.equal(pickProject('p1', [project('f1', { canCreateWorktree: false })]), '')
  assert.equal(projectChoices([]).some((c) => c.value === ADD_PROJECT), false)
})

test('a project path must be absolute, short and clean', () => {
  assert.equal(projectPathProblem('C:\\code\\app'), null)
  assert.equal(projectPathProblem('C:/code/app'), null)
  assert.equal(projectPathProblem('\\\\server\\share\\app'), null)
  assert.equal(projectPathProblem('/home/me/app'), null)
  assert.match(projectPathProblem('') ?? '', /Enter/)
  assert.match(projectPathProblem('code/app') ?? '', /absolute/)
  assert.match(projectPathProblem('--kind folder') ?? '', /absolute/)
  assert.match(projectPathProblem('C:\\a\nb') ?? '', /control/)
  assert.match(projectPathProblem('/' + 'x'.repeat(MAX_PATH_CHARS)) ?? '', /at most/)
})
