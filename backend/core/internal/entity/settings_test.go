package entity

import "testing"

func TestSettingsThemeString(t *testing.T) {
	t.Parallel()

	tests := []struct {
		theme SettingsTheme
		want  string
	}{
		{Dark, "dark"},
		{Light, "light"},
		{CatppuccinMacchiato, "catppuccin-macchiato"},
		{CatppuccinLatte, "catppuccin-latte"},
		{TokyoNight, "tokyo-night"},
		{Nord, "nord"},
		{Dracula, "dracula"},
		{GruvboxDark, "gruvbox-dark"},
		{SettingsTheme(255), "dark"},
	}
	for _, test := range tests {
		if got := test.theme.String(); got != test.want {
			t.Errorf("SettingsTheme(%d).String() = %q, want %q", test.theme, got, test.want)
		}
	}
}
