import { useColorScheme } from 'react-native'

// The web app's colours (src/index.css), light and dark
const light = {
  primary: '#2d5016',
  secondary: '#6b8f5e',
  background: '#f0f7ef',
  card: '#ffffff',
  text: '#222222',
  muted: '#888888',
  border: '#c8e6c9',
  separator: '#e5e5e5',
  error: '#c62828',
  onPrimary: '#ffffff',
  todayBackground: '#e8f5e9',
}

const dark: typeof light = {
  primary: '#4f9d5c',
  secondary: '#9bbf90',
  background: '#14170f',
  card: '#212720',
  text: '#e8e6e1',
  muted: '#9a9a92',
  border: '#2f3d2c',
  separator: '#33362f',
  error: '#ef5350',
  onPrimary: '#ffffff',
  todayBackground: '#191d15',
}

export type Colors = typeof light

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light
}
