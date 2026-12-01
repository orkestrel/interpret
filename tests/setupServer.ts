// Server/Node test helpers loaded by Node-only projects such as `tests/tree.test.ts`.
import type { Matrix } from '@orkestrel/test'
import { resolve } from 'node:path'
import { readMatrix } from '@orkestrel/test/server'

/** Resolves the Markdown matrix fixture directory for this repository. */
export const MATRICES_DIRECTORY = resolve(import.meta.dirname, 'fixtures/matrices')

/** Reads one test-only Markdown decision or transition matrix by scope name. */
export function readInterpretMatrix(scope: string): Matrix {
	return readMatrix(MATRICES_DIRECTORY, scope)
}
