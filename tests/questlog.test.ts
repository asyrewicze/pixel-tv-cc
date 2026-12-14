import { expect, test } from 'claude-code/testing'
import { commandGist, describe, heard } from '../hooks/questlog'

test('shell commands show what they do, not setup or full paths', async () => {
  expect(commandGist('D=/Users/me/Documents/GitHub/pixel-tv-cc; claude plugin validate $D')).toBe('claude plugin validate $D')
  expect(commandGist('cd /Users/me/Documents/GitHub/pixel-tv-cc && git commit -q -m hi')).toBe('git commit -q -m hi')
  expect(commandGist('M=/a/b; F=$M/hooks/x.ts; sed -n 1,5p $F')).toBe('sed -n 1,5p $F')
  expect(commandGist('cat /Users/me/projects/app/src/index.ts')).toBe('cat index.ts')
  expect(commandGist('cd "/Users/me/My Folder" && ls -la ~/Documents/notes')).toBe('ls -la notes')
  expect(commandGist('export FOO=1 && npm test')).toBe('npm test')
  expect(commandGist('npm test')).toBe('npm test')
  expect(describe('Bash', { command: 'D=/Users/me/x; cd $D && git push -q' })).toBe('CASTS git push -q')
})

test("the log tells the person's words from what Claude Code sends itself", () => {
  const notice = '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n<summary>Agent "Run test suite" finished</summary>\n</task-notification>'
  expect(heard('fix   the tests', { kind: 'composer' })).toEqual({ text: 'P1: fix the tests', kind: 'player' })
  expect(heard('from my phone', { kind: 'bridge' })).toEqual({ text: 'P1: from my phone', kind: 'player' })
  expect(heard('no stamp', undefined)).toEqual({ text: 'P1: no stamp', kind: 'player' })
  expect(heard(notice, { kind: 'task-notification' })).toEqual({ text: 'NEWS: Agent "Run test suite" finished', kind: 'info' })
  expect(heard('<task-notification><task-id>b1</task-id></task-notification>', { kind: 'unclassified' })).toEqual({ text: 'NEWS: A TASK REPORTS BACK', kind: 'info' })
  expect(heard('<agent-message from="a1">done</agent-message>', { kind: 'peer' })).toEqual({ text: 'AN ALLY SENDS WORD', kind: 'info' })
  expect(heard('<agent-message from="a1">done</agent-message>', undefined)).toEqual({ text: 'AN ALLY SENDS WORD', kind: 'info' })
  expect(heard('check the deploy', { kind: 'scheduled-trigger' })).toEqual({ text: 'A SCHEDULED QUEST BEGINS', kind: 'info' })
  expect(heard('hello from slack', { kind: 'channel' })).toEqual({ text: 'A MESSAGE ARRIVES', kind: 'info' })
  expect(heard('my words', { kind: 'plugin', asUser: true })).toEqual({ text: 'P1: my words', kind: 'player' })
})
