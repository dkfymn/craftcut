// Minimal React-shaped stub: enough for zustand's vanilla + react bindings.
const React = {
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
  useRef: (v) => ({ current: v }),
  useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect: () => {},
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
  createElement: () => null,
  createRef: () => ({ current: null }),
  Fragment: 'fragment'
}
React.default = React
export const useSyncExternalStore = React.useSyncExternalStore
export const useRef = React.useRef
export const useState = React.useState
export const useEffect = React.useEffect
export const useMemo = React.useMemo
export const useCallback = React.useCallback
export default React