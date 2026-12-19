import { expect, test, type Page } from '@playwright/test'

// The smoke test of spec 007 (quickstart.md) against a real backend: editor, questions, Hub.
// The SystemRoot provider asks which component type to create for a new Entity.

const VSUM = 'E2E SystemRoot'
const ROOT = 'http://vitruv.tools/methodologisttemplate/model2#//Root'
const SYSTEM = 'http://vitruv.tools/methodologisttemplate/model#//System'
const QUESTION = 'Select the component type to create in the System model'
const COMMENT = 'Checked by the end-to-end test'
const RED = '#ff1744'
const BLUE = '#2979ff'

test('editor, questions and Hub work against the backend', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))

    // Quickstart row 1.1: the removed Vitruv-Server bridge must stay unused. The backend no longer
    // has the endpoint, so the test answers it as an available server would.
    const bridgeRequests: string[] = []
    await page.route('**/v1/vitruv-server', (route) => {
        bridgeRequests.push(route.request().url())
        return route.fulfill({ json: { isAvailable: true } })
    })

    await test.step('sign in at Keycloak as the demo user', async () => {
        await page.goto('/')
        await signInAtKeycloak(page)
        await expect(page.getByText('VSUMs')).toBeVisible()
        await expect(page).toHaveURL(/\/editor$/)
    })

    await test.step('create a VSUM and open the Root view', async () => {
        await page
            .getByRole('button')
            .filter({ has: page.getByTestId('AddIcon') })
            .click()
        await page.getByLabel('Name').fill(VSUM)
        await page.getByRole('combobox').click()
        await page.getByRole('option', { name: 'SystemRootVsum' }).click()
        await page.getByRole('button', { name: 'Create' }).click()

        // The database is fresh, so the server's VSUMs are exactly the one just created.
        const vsumList = page
            .getByRole('list')
            .filter({ has: page.getByRole('button', { name: VSUM, exact: true }) })
        await expect(vsumList.getByRole('button')).toHaveText([VSUM])
        expect(bridgeRequests).toEqual([])

        await openView(page, ROOT)
        await expect(treeItem(page, 'Root')).toBeVisible()
    })

    await test.step('add an Entity, update and answer the question', async () => {
        await addEntityAndUpdate(page)
        await page.getByRole('radio', { name: 'Server' }).check()
        await page.getByRole('button', { name: 'Submit' }).click()
        await expect(page.getByText('Propagation requires your input')).toBeHidden()
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeDisabled()
    })

    await test.step('add a second Entity and park its question', async () => {
        await addEntityAndUpdate(page)
        await page.getByRole('button', { name: 'Close dialog and view' }).click()
        await expect(page.getByText('Open inconsistency saved.')).toBeVisible()
    })

    await test.step('comment on the parked item in the Hub, visualize and resolve it', async () => {
        // The view dialog marks the page behind it aria-hidden; the shell's top bar stays clickable.
        await page.getByRole('link', { name: 'Inconsistency Hub', includeHidden: true }).click()
        await page.getByText(QUESTION).first().click()

        await page.getByRole('tab', { name: 'Comments' }).click()
        await page.getByPlaceholder(/Leave a comment/).fill(COMMENT)
        await page.getByRole('button', { name: 'Comment', exact: true }).click()
        await expect(page.getByText(COMMENT)).toBeVisible()

        // Crashed on duplicate tree item ids before PR #61.
        await page.getByRole('tab', { name: 'Visualization' }).click()
        await expect(page.getByText('Model overview')).toBeVisible()
        await expect(treeItem(page, 'Root')).toBeVisible()
        await expect(page.locator('svg[id^="hub_mermaid_"]')).toBeVisible()
        await checkHubDiagram(page)
        expect(pageErrors).toEqual([])

        await page.getByRole('button', { name: '+ choice' }).click()
        await page.getByRole('radio', { name: 'Device' }).check()
        await page.getByRole('button', { name: 'Submit' }).click()
        await page.getByRole('button', { name: 'Resolve' }).click()
        await expect(page.getByText('Inconsistency resolved; VSUM updated.')).toBeVisible()
        // The item description, not the resolution comment ("Selected choice: Device").
        await expect(page.getByText(/Resolved by: .+\sChoice: Device/)).toBeVisible()
    })

    await test.step('quickstart row 5.1: the item address in a new tab, an unknown address', async () => {
        await expect(page).toHaveURL(/\/hub\/items\/[^/]+$/)
        const tab = await page.context().newPage()
        tab.on('pageerror', (error) => pageErrors.push(error.message))
        await tab.goto(page.url())
        await expect(tab.getByRole('heading', { level: 1, name: QUESTION })).toBeVisible()
        await tab.goto('/unknown')
        await expect(tab.getByRole('heading', { name: 'Page not found' })).toBeVisible()
        await tab.close()
    })

    await test.step('the editor shows both answers in the System model', async () => {
        await page.getByRole('link', { name: 'Editor' }).click()
        await openView(page, SYSTEM)
        await treeItem(page, 'System').click()
        await checkEditorDiagram(page)
        await page.keyboard.press('ArrowRight')
        await expect(treeItem(page, 'Server')).toBeVisible()
        await expect(treeItem(page, 'Device')).toBeVisible()

        // Quickstart row 5.1: a reload on /editor reopens the remembered view.
        await page.reload()
        await expect(page).toHaveURL(/\/editor$/)
        await expect(treeItem(page, 'System')).toBeVisible()
    })

    await test.step('open Model knowledge and sign out', async () => {
        await page.getByRole('button', { name: 'Model knowledge' }).click()
        await expect(page.getByRole('heading', { name: 'Model knowledge' })).toBeVisible()
        await page.getByRole('button', { name: 'Cancel' }).click()

        await dismissNotifications(page)
        // Sign-out ends the Keycloak session too, so Keycloak asks for the password again.
        await page.getByRole('button', { name: 'Sign out' }).click()
        await expect(page.getByLabel('Password', { exact: true })).toBeVisible()

        // Quickstart row 5.1: signed out, /hub asks for sign-in and then opens the Hub.
        await page.goto('/hub')
        await signInAtKeycloak(page)
        await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible()
        await expect(page).toHaveURL(/\/hub$/)
        expect(pageErrors).toEqual([])
        expect(bridgeRequests).toEqual([])
    })
})

/** Keycloak's sign-in page of VitruvAuthService's local setup, with its demo user. */
async function signInAtKeycloak(page: Page): Promise<void> {
    await page.getByLabel('Username or email').fill('demo')
    await page.getByLabel('Password', { exact: true }).fill('vitruv-demo')
    await page.getByRole('button', { name: 'Sign In' }).click()
}

async function openView(page: Page, selectableObject: string): Promise<void> {
    await page.getByText(VSUM, { exact: true }).click()
    await page.getByText('default', { exact: true }).click()
    await page.getByText(selectableObject, { exact: true }).click()
    await page.getByRole('button', { name: 'Open View' }).click()
}

async function addEntityAndUpdate(page: Page): Promise<void> {
    const root = treeItem(page, 'Root')
    await root.hover()
    await root.getByTestId('AddIcon').first().click()
    await page.getByRole('menuitem', { name: 'entities : Entity' }).click()
    await page.getByRole('button', { name: 'Update', exact: true }).click()
    await expect(page.getByText('Propagation requires your input')).toBeVisible()
}

/**
 * The Hub's diagram (spec 007 T104): a red ring on the inconsistency (joint 004 FR-016), a blue
 * ring after a click on an element, wheel zoom and drag pan on an empty spot.
 */
async function checkHubDiagram(page: Page): Promise<void> {
    const svg = page.locator('svg[id^="hub_mermaid_"]')
    const stage = svg.locator('xpath=..')
    const viewport = stage.locator('xpath=../..')
    const strokes = () =>
        page
            .locator('g.inconsistency-highlight-layer rect:not([stroke-opacity])')
            .evaluateAll((rings) => rings.map((ring) => ring.getAttribute('stroke')))
    await expect.poll(strokes).toEqual([RED])

    // Click before zooming and panning, while every element is inside the clipped viewport.
    const node = await page.locator('g.node[data-hub-resource-id]').last().boundingBox()
    if (!node) throw new Error('The Hub diagram has no element')
    await page.mouse.click(node.x + node.width / 2, node.y + node.height / 2)
    await expect.poll(strokes).toContain(BLUE)

    const width = () => svg.evaluate((element) => element.getBoundingClientRect().width)
    const widthBefore = await width()
    const corner = await viewport.boundingBox()
    if (!corner) throw new Error('The Hub diagram is not shown')
    await page.mouse.move(corner.x + 4, corner.y + 4)
    await page.mouse.wheel(0, -100)
    await expect.poll(width).toBeGreaterThan(widthBefore)

    const transformBefore = await stage.evaluate((element) => element.style.transform)
    await drag(page, corner.x + 4, corner.y + 4)
    await expect
        .poll(() => stage.evaluate((element) => element.style.transform))
        .not.toBe(transformBefore)
}

/** The editor's diagram of the selected element zooms and pans (joint 002 FR-017). */
async function checkEditorDiagram(page: Page): Promise<void> {
    const svg = page.locator('svg[id^="mermaid_"]')
    await expect(svg.locator('#svg-pan-zoom-controls')).toBeVisible()
    const view = svg.locator('g.svg-pan-zoom_viewport')
    const transform = () =>
        view.evaluate(
            (element) => `${element.getAttribute('transform')} ${element.style.transform}`,
        )

    const center = await svg.boundingBox()
    if (!center) throw new Error('The editor diagram is not shown')
    const x = center.x + center.width / 2
    const y = center.y + center.height / 2
    const beforeZoom = await transform()
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, -100)
    await expect.poll(transform).not.toBe(beforeZoom)

    const beforePan = await transform()
    await drag(page, x, y)
    await expect.poll(transform).not.toBe(beforePan)
}

async function drag(page: Page, x: number, y: number): Promise<void> {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 40, y + 30, { steps: 5 })
    await page.mouse.up()
}

function treeItem(page: Page, label: string) {
    return page
        .getByRole('treeitem')
        .filter({ has: page.getByText(label, { exact: true }) })
        .first()
}

async function dismissNotifications(page: Page): Promise<void> {
    for (const dismiss of await page.getByRole('button', { name: 'Dismiss' }).all()) {
        await dismiss.click()
    }
}
