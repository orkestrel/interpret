import type { ContractInterface } from '@orkestrel/contract'
import { createContract } from '@orkestrel/contract'
import { arrayShape } from '@orkestrel/contract'
import {
	accountShape,
	amendmentShape,
	documentDeclarationShape,
	interpretationShape,
	readNumberShape,
	readbackResultShape,
} from './shapers.js'

/** Publishes an `Interpretation`'s JSON projection as a contract, read through `projectInterpretation`. */
export const interpretationContract: ContractInterface<unknown> =
	createContract(interpretationShape)

/** Publishes an `Account`'s JSON projection as a contract, read through `projectAccount`. */
export const accountContract: ContractInterface<unknown> = createContract(accountShape)

/** Publishes a `ReadbackResult` as a contract. */
export const readbackResultContract: ContractInterface<unknown> =
	createContract(readbackResultShape)

/** Publishes an `Amendment` as a contract, which `amend` admits one through. */
export const amendmentContract: ContractInterface<unknown> = createContract(amendmentShape)

/** Publishes what `scanNumbers` returns as a contract. */
export const readNumbersContract: ContractInterface<unknown> = createContract(
	arrayShape(readNumberShape),
)

/** Publishes one {@link DocumentDeclaration} as a contract. */
export const documentDeclarationContract: ContractInterface<unknown> =
	createContract(documentDeclarationShape)

/** Publishes what `scanDeclarations` returns as a contract. */
export const documentDeclarationsContract: ContractInterface<unknown> = createContract(
	arrayShape(documentDeclarationShape),
)
