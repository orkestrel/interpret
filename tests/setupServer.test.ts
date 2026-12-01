import { describe, expect, it } from 'vitest'
import { MATRICES_DIRECTORY, readInterpretMatrix } from './setupServer.js'

describe('server matrix setup helpers', () => {
	it('reads named test-only Markdown matrices from the repository fixture directory', () => {
		expect(MATRICES_DIRECTORY).toMatch(/matrices$/u)
		expect(readInterpretMatrix('lifecycle').rows).toHaveLength(15)
		expect(readInterpretMatrix('matching').rows).toHaveLength(5)
		expect(readInterpretMatrix('clarifier').rows).toHaveLength(7)
	})
})
