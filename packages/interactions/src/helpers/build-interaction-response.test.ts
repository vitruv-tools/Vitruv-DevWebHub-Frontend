import { describe, expect, it } from 'vitest'
import { buildInteractionResponse, getInteractionKind } from './build-interaction-response.ts'

const confirmationInteraction = {
    eClass: 'http://vitruv.tools/change/interaction#//ConfirmationUserInteraction',
    message: 'Proceed?',
}

describe('buildInteractionResponse', () => {
    it('builds confirmation response', () => {
        const answer = buildInteractionResponse(confirmationInteraction, true)
        expect(answer.confirmed).toBe(true)
        expect(answer.message).toBe('Proceed?')
        expect(getInteractionKind(confirmationInteraction)).toBe('confirmation')
    })

    it('builds single selection response', () => {
        const interaction = {
            eClass: 'http://vitruv.tools/change/interaction#//MultipleChoiceSingleSelectionUserInteraction',
            message: 'Pick one',
            choices: ['A', 'B'],
        }
        const answer = buildInteractionResponse(interaction, 1)
        expect(answer.selectedIndex).toBe(1)
    })
})
