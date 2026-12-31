const themeDefinitions = [
  { id: 'dark', name: 'Default dark', isDark: true, themeColor: '#1c2128' },
  { id: 'light', name: 'Default light', isDark: false, themeColor: '#ffffff' },
  {
    id: 'catppuccin-macchiato',
    name: 'Catppuccin Macchiato',
    isDark: true,
    themeColor: '#24273a',
  },
  {
    id: 'catppuccin-latte',
    name: 'Catppuccin Latte',
    isDark: false,
    themeColor: '#eff1f5',
  },
  { id: 'tokyo-night', name: 'Tokyo Night', isDark: true, themeColor: '#1a1b26' },
  { id: 'nord', name: 'Nord', isDark: true, themeColor: '#2e3440' },
  { id: 'dracula', name: 'Dracula', isDark: true, themeColor: '#282a36' },
  { id: 'gruvbox-dark', name: 'Gruvbox Dark', isDark: true, themeColor: '#282828' },
];

function getThemeDefinition(theme) {
  return themeDefinitions.find((definition) => definition.id === theme) ?? themeDefinitions[0];
}

export { themeDefinitions, getThemeDefinition };
