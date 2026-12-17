import { createTheme, MantineColorsTuple } from '@mantine/core';

// Warm terracotta-sienna primary ramp matching the Aurora design system.
const aurora: MantineColorsTuple = [
  '#fcf2ee',
  '#f6dfd5',
  '#ebbda9',
  '#df977a',
  '#d47753',
  '#c45f3b',
  '#a84c2e',
  '#8c3d24',
  '#70301c',
  '#542314',
];

// Warm espresso-cocoa neutral ramp for Mantine dark mode surfaces and borders.
const dark: MantineColorsTuple = [
  '#f6eee8',
  '#d9cbc2',
  '#b4a296',
  '#8f7d72',
  '#5d4d44',
  '#42352e',
  '#2c221d',
  '#1e1714',
  '#18120f',
  '#130e0c',
];

export const auroraTheme = createTheme({
  primaryColor: 'aurora',
  primaryShade: { light: 6, dark: 6 },
  colors: {
    aurora,
    dark,
  },
  fontFamily:
    'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif',
  fontFamilyMonospace:
    '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  headings: {
    fontFamily:
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif',
    fontWeight: '700',
  },
  defaultRadius: 'md',
  cursorType: 'pointer',
  components: {
    Button: {
      defaultProps: {
        radius: 'md',
      },
    },
    Modal: {
      defaultProps: {
        radius: 'lg',
        centered: true,
      },
    },
    TextInput: {
      defaultProps: {
        radius: 'md',
      },
    },
    Textarea: {
      defaultProps: {
        radius: 'md',
      },
    },
    Select: {
      defaultProps: {
        radius: 'md',
      },
    },
    NumberInput: {
      defaultProps: {
        radius: 'md',
      },
    },
    PasswordInput: {
      defaultProps: {
        radius: 'md',
      },
    },
  },
});
