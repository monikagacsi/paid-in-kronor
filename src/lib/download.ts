/** Hands the user a file made on this device. */
export function saveFile(name: string, text: string, type: string) {
  const address = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = address
  link.download = name
  link.click()
  // The browser needs the file a little longer than this moment.
  setTimeout(() => URL.revokeObjectURL(address), 60_000)
}
