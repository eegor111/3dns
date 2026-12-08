/**
 * Runs one compiled physiology model (an FMU turned into WebAssembly by the
 * Bodylight.js compiler) and exposes a tiny API: reset, step, read, write.
 *
 * Big picture: the `.js` file holds the whole simulator (model equations + solver).
 * The `.xml` file lists its variables; each has a number ("value reference") that
 * the simulator uses instead of the name.
 */

/** The handful of Emscripten functions we use from the compiled module */
interface EmscriptenModule {
  _malloc: (bytes: number) => number
  _free: (ptr: number) => void
  setValue: (ptr: number, value: number, type: 'i32' | 'double') => void
  getValue: (ptr: number, type: 'i32' | 'double') => number
  addFunction: (fn: (...args: number[]) => void, signature: string) => number
  lengthBytesUTF8: (text: string) => number
  stringToUTF8: (text: string, ptr: number, maxBytes: number) => void
  _createFmi2CallbackFunctions: (loggerPtr: number) => number
  _fmi2Instantiate: (name: number, type: number, guid: number, resources: number, callbacks: number, visible: number, logging: number) => number
  _fmi2SetupExperiment: (inst: number, tolDefined: number, tol: number, start: number, stopDefined: number, stop: number) => number
  _fmi2EnterInitializationMode: (inst: number) => number
  _fmi2ExitInitializationMode: (inst: number) => number
  _fmi2Reset: (inst: number) => number
  _fmi2DoStep: (inst: number, t: number, dt: number, noSetPrior: number) => number
  _fmi2GetReal: (inst: number, vrs: number, n: number, values: number) => number
  _fmi2SetReal: (inst: number, vrs: number, n: number, values: number) => number
  _fmi2FreeInstance: (inst: number) => void
}

type ModuleFactory = (options: Record<string, unknown>) => Promise<EmscriptenModule>

export interface FmuVariable {
  name: string
  valueReference: number
  causality?: string
  variability?: string
  start?: number
}

export interface FmuInstance {
  /** Variables by Modelica name, read from the .xml */
  variables: Map<string, FmuVariable>
  /** Put the model back to its starting state (t = 0) */
  reset: () => void
  /** Advance the model from time t by dt seconds */
  doStep: (t: number, dt: number) => boolean
  getReal: (valueReference: number) => number
  setReal: (valueReference: number, value: number) => boolean
  free: () => void
}

const FMI_OK_OR_WARNING = 1 // fmi2OK = 0, fmi2Warning = 1

/** Fetch the .xml and list its variables */
async function loadVariables(xmlUrl: string): Promise<{ guid: string; identifier: string; variables: Map<string, FmuVariable> }> {
  const text = await fetch(xmlUrl).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${xmlUrl}: ${r.status}`))))
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  const root = doc.documentElement
  const guid = root.getAttribute('guid') ?? ''
  const identifier = doc.querySelector('CoSimulation')?.getAttribute('modelIdentifier') ?? root.getAttribute('modelName') ?? ''
  const variables = new Map<string, FmuVariable>()
  doc.querySelectorAll('ScalarVariable').forEach((el) => {
    const name = el.getAttribute('name')
    const vr = el.getAttribute('valueReference')
    if (!name || vr === null) return
    const start = el.querySelector('Real')?.getAttribute('start')
    variables.set(name, {
      name,
      valueReference: Number(vr),
      causality: el.getAttribute('causality') ?? undefined,
      variability: el.getAttribute('variability') ?? undefined,
      start: start !== null && start !== undefined ? Number(start) : undefined
    })
  })
  return { guid, identifier, variables }
}

/**
 * Fetch the .js simulator and run it to get its factory function.
 * The file is a classic (non-module) script that defines one global-like variable
 * named after the model, so we evaluate it in its own scope and return that variable.
 */
async function loadFactory(jsUrl: string, exportName: string): Promise<ModuleFactory> {
  const source = await fetch(jsUrl).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${jsUrl}: ${r.status}`))))
  const factory = new Function(`${source}\nreturn ${exportName};`)() as ModuleFactory
  if (typeof factory !== 'function') throw new Error(`${jsUrl}: no ${exportName} factory`)
  return factory
}

/** Load and initialise one compiled model. `baseUrl` + name + `.js` / `.xml` */
export async function loadFmu(baseUrl: string, name: string): Promise<FmuInstance> {
  const [{ guid, identifier, variables }, factory] = await Promise.all([
    loadVariables(`${baseUrl}${name}.xml`),
    loadFactory(`${baseUrl}${name}.js`, name)
  ])
  const M = await factory({ print: () => {}, printErr: () => {} })

  const cString = (text: string): number => {
    const bytes = M.lengthBytesUTF8(text) + 1
    const ptr = M._malloc(bytes)
    M.stringToUTF8(text, ptr, bytes)
    return ptr
  }

  // The FMU reports messages through this callback; we ignore them for now.
  const logger = M.addFunction(() => {}, 'viiiiii')
  const callbacks = M._createFmi2CallbackFunctions(logger)
  // 1 = co-simulation (the FMU carries its own solver). 'file:///' = where its resources live.
  const inst = M._fmi2Instantiate(cString(identifier || name), 1, cString(guid), cString('file:///'), callbacks, 0, 0)
  if (!inst) throw new Error(`${name}: fmi2Instantiate failed`)

  const initialise = () => {
    M._fmi2SetupExperiment(inst, 0, 0, 0, 0, 0)
    M._fmi2EnterInitializationMode(inst)
    M._fmi2ExitInitializationMode(inst)
  }
  initialise()

  // Scratch memory for one value reference and one value, reused on every call
  const vrPtr = M._malloc(4)
  const valuePtr = M._malloc(8)

  return {
    variables,
    reset: () => {
      M._fmi2Reset(inst)
      initialise()
    },
    doStep: (t, dt) => M._fmi2DoStep(inst, t, dt, 1) <= FMI_OK_OR_WARNING,
    getReal: (vr) => {
      M.setValue(vrPtr, vr, 'i32')
      M._fmi2GetReal(inst, vrPtr, 1, valuePtr)
      return M.getValue(valuePtr, 'double')
    },
    setReal: (vr, value) => {
      M.setValue(vrPtr, vr, 'i32')
      M.setValue(valuePtr, value, 'double')
      return M._fmi2SetReal(inst, vrPtr, 1, valuePtr) <= FMI_OK_OR_WARNING
    },
    free: () => {
      M._fmi2FreeInstance(inst)
      M._free(vrPtr)
      M._free(valuePtr)
    }
  }
}
