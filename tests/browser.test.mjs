import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { chromium } from 'playwright-core'

test('real browser: drag handles, insertion, keyboard, persistence, isolation and CRUD', async () => {
  const executablePath = process.env.BROWSER_EXECUTABLE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  assert.ok(existsSync(executablePath), 'Set BROWSER_EXECUTABLE to a Chromium browser executable')
  const root = process.cwd()
  const server = createServer(async (req, res) => {
    try {
      let file = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).slice(1)
      if (!file) file = 'panel/index.html'
      if (!/^(panel\/|src\/)/.test(file) || file.includes('..')) { res.writeHead(404); res.end(); return }
      if (!path.extname(file)) file += '.ts'
      const source = await readFile(path.join(root, file), 'utf8')
      res.setHeader('Content-Type', file.endsWith('.ts') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html')
      res.end(file.endsWith('.ts') ? ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText : source)
    } catch { res.writeHead(404); res.end() }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 900 } })
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      let context = { workspaceId: 'synthetic-A', displayName: 'Synthetic workspace', branch: '', terminals: [] }
      const handlers = new Set(), listeners = new Set()
      const data = JSON.parse(localStorage.getItem('synthetic-todos') || '{}')
      window.orca = {
        host: { call: async () => context },
        plugin: { request: async () => window.scopeGate || ({ context, error: '' }) },
        storage: {
          keys: async () => Object.keys(data), get: async key => data[key] ?? null,
          set: async (key, value) => { data[key] = value; localStorage.setItem('synthetic-todos', JSON.stringify(data)); for (const cb of listeners) cb({ key }) },
          onDidChange: cb => { listeners.add(cb); return { dispose: () => listeners.delete(cb) } }
        },
        on: (event, cb) => { if (event === 'workspace.changed') handlers.add(cb); return { dispose: () => handlers.delete(cb) } }
      }
      window.switchSynthetic = id => { context = { ...context, workspaceId: id }; for (const cb of handlers) cb({ context }) }
      window.redactSynthetic = () => { for (const cb of handlers) cb({ context: { displayName: 'Synthetic workspace' } }) }
    })
    await page.goto(`http://127.0.0.1:${server.address().port}/panel/index.html`)
    await page.addStyleTag({ content: ':root{--orca-background:#171717;--orca-foreground:#eee;--orca-muted:#252525;--orca-card:#202020;--orca-border:#444;--orca-input:#444;--orca-ring:#7db6ff;--orca-primary:#79b2ff;--orca-secondary:#252525;--orca-accent:#333;--orca-muted-foreground:#aaa;--orca-destructive:#f88}' })
    const names = () => page.locator('.task-text').allTextContents()
    async function waitOrder(order) { await page.waitForFunction(want => JSON.stringify([...document.querySelectorAll('.task-text')].map(n => n.textContent)) === JSON.stringify(want) && !document.querySelector('#add').disabled === !!document.querySelector('#new-task').value.trim(), order) }
    async function add(text, count) { await page.locator('#new-task').fill(text); await page.locator('#add').click(); await page.waitForFunction(n => document.querySelectorAll('.item').length === n && document.querySelector('#status').textContent === '', count) }
    await add('First synthetic task', 1); await add('第二条合成待办', 2); await add('Third synthetic task', 3)
    await page.locator('.grip').nth(2).dragTo(page.locator('.item').nth(0), { targetPosition: { x: 100, y: 2 } })
    await waitOrder(['Third synthetic task', 'First synthetic task', '第二条合成待办'])
    await page.locator('.grip').first().focus(); await page.keyboard.press('ArrowDown')
    await waitOrder(['First synthetic task', 'Third synthetic task', '第二条合成待办'])
    await page.locator('.task-label input').nth(1).check()
    await page.waitForFunction(() => document.querySelector('#status').textContent === '')
    assert.deepEqual(await names(), ['First synthetic task', 'Third synthetic task', '第二条合成待办'])
    await page.reload(); await waitOrder(['First synthetic task', 'Third synthetic task', '第二条合成待办'])
    assert.equal(await page.locator('.task-label input').nth(1).isChecked(), true)
    await page.evaluate(() => window.switchSynthetic('synthetic-B')); await page.waitForSelector('.empty')
    await add('B only', 1)
    await page.evaluate(() => {
      window.scopeGate = new Promise(resolve => { window.finishScope = resolve })
      window.redactSynthetic(); window.switchSynthetic('synthetic-B')
      window.finishScope({ context: { workspaceId: 'synthetic-A', displayName: 'Late A' }, error: '' }); window.scopeGate = null
    })
    await waitOrder(['B only'])
    await page.evaluate(() => window.switchSynthetic('synthetic-A')); await waitOrder(['First synthetic task', 'Third synthetic task', '第二条合成待办'])
    await page.evaluate(() => {
      document.querySelector('.grip').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }))
      window.switchSynthetic('synthetic-B')
    })
    await waitOrder(['B only']); await page.locator('.item').dispatchEvent('drop', { clientY: 2 }); assert.deepEqual(await names(), ['B only'])
    await page.evaluate(() => window.switchSynthetic('synthetic-A')); await waitOrder(['First synthetic task', 'Third synthetic task', '第二条合成待办'])
    await page.getByRole('button', { name: 'Edit First synthetic task', exact: true }).click()
    await page.getByRole('textbox', { name: 'Edit task', exact: true }).fill('Edited synthetic task')
    await page.getByRole('button', { name: 'Save', exact: true }).click(); await waitOrder(['Edited synthetic task', 'Third synthetic task', '第二条合成待办'])
    await page.getByRole('button', { name: 'Delete Edited synthetic task', exact: true }).click()
    await page.getByRole('button', { name: 'Keep task', exact: true }).click(); assert.equal(await page.locator('.item').count(), 3)
    await page.getByRole('button', { name: 'Delete Edited synthetic task', exact: true }).click()
    await page.getByRole('button', { name: 'Confirm delete', exact: true }).click(); await waitOrder(['Third synthetic task', '第二条合成待办'])
    await add('Long中文合成文本'.repeat(30), 3)
    await page.setViewportSize({ width: 280, height: 900 })
    const targetBox = await page.locator('.item').nth(1).boundingBox()
    await page.locator('.grip').first().dragTo(page.locator('.item').nth(1), { targetPosition: { x: 70, y: targetBox.height - 3 } })
    await waitOrder(['第二条合成待办', 'Third synthetic task', 'Long中文合成文本'.repeat(30)])
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.addStyleTag({ content: ':root{--orca-background:#171717;--orca-foreground:#eee;--orca-muted:#252525;--orca-card:#202020;--orca-border:#444;--orca-input:#444;--orca-ring:#7db6ff;--orca-primary:#79b2ff;--orca-secondary:#252525;--orca-accent:#333;--orca-muted-foreground:#aaa;--orca-destructive:#f88}' })
    await mkdir('.orca', { recursive: true }); await page.screenshot({ path: '.orca/drag-dark-280.png', fullPage: true })
    await page.addStyleTag({ content: ':root{--orca-background:#fff;--orca-foreground:#222;--orca-card:#fafafa;--orca-muted:#eee;--orca-border:#ddd;--orca-input:#bbb;--orca-muted-foreground:#666;--orca-secondary:#eee;--orca-accent:#ddd;--orca-destructive:#b22;--orca-primary:#2465c9}' })
    await page.setViewportSize({ width: 420, height: 900 }); await page.screenshot({ path: '.orca/drag-light-420.png', fullPage: true })
    assert.deepEqual(errors, [])
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)) }
})
