export type DebounceFunction<T extends (...args: never[]) => void> = {
  (...args: Parameters<T>): void
  force: (...args: Parameters<T>) => void
  flush: () => void
  cancel: () => void
}

export const debounce = <T extends (...args: never[]) => void>(
  func: T,
  delay: number
): DebounceFunction<T> => {
  // ReturnType<typeof setTimeout> rather than NodeJS.Timeout: this is a browser
  // library and must not depend on @types/node.
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  let pending: Parameters<T> | undefined

  const run = () => {
    const args = pending
    pending = undefined
    if (args) {
      func(...args)
    }
  }

  const debouncedFn = (...args: Parameters<T>) => {
    clearTimeout(timeoutId)
    pending = args
    timeoutId = setTimeout(run, delay)
  }

  // Force immediate execution with provided args
  debouncedFn.force = (...args: Parameters<T>) => {
    clearTimeout(timeoutId)
    pending = undefined
    func(...args)
  }

  debouncedFn.flush = () => {
    clearTimeout(timeoutId)
    run()
  }

  // Cancel pending execution
  debouncedFn.cancel = () => {
    clearTimeout(timeoutId)
    pending = undefined
  }

  return debouncedFn
}
