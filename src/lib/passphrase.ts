export const SHORTEST = 12

/** What is wrong with a new passphrase, if anything. */
export function checkNew(passphrase: string, again: string): { passphrase?: string; again?: string } {
  if ([...passphrase].length < SHORTEST) return { passphrase: `Use at least ${SHORTEST} characters. Four random words work well.` }
  return passphrase === again ? {} : { again: 'The two don’t match. Type it again.' }
}
