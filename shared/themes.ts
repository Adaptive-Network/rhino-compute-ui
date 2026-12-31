// How a workspace looks. The variables are NodePen's own (its lat.md/theme.md), so an editor takes them as they are.
// main.css gives the app around the editor the same colours. A variable that is left out keeps NodePen's default.

type Variables = Record<`--np-${string}`, string>;
/** The app's main button, the shadow under its cards, and its links. */
type AppVariables = { "--button": string; "--button-ink": string; "--node-shadow": string; "--ui-primary": string } & Partial<Record<"--ui-radius" | "--card-radius" | "--font-sans", string>>;
type Look = { editor: Variables; app: AppVariables };
/** `highlight` colours the 3D preview and the sample's group, which NodePen takes from data instead of variables. */
type Theme = { label: string; highlight: string } & ({ light: Look; dark: Look } | { light?: undefined; dark?: undefined });

const clayShape: Variables = {
  "--np-node-radius": "16px", "--np-node-label-radius": "12px", "--np-control-radius": "8px", "--np-group-radius": "16px",
  "--np-sidebar-radius": "18px", "--np-menu-radius": "16px", "--np-dialog-radius": "20px",
};
const systemFont = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const monotoneShape: Variables = {
  "--np-node-radius": "0px", "--np-node-label-radius": "0px", "--np-control-radius": "0px", "--np-group-radius": "0px",
  "--np-sidebar-radius": "0px", "--np-menu-radius": "0px", "--np-dialog-radius": "0px", "--np-model-radius": "0px", "--np-model-preview-radius": "0px", "--np-field-radius": "0px",
  "--np-font-sans": systemFont, "--np-font-panel": systemFont, "--np-font-panel-weight": "600",
};
const sharp = { "--ui-radius": "0rem", "--card-radius": "0px", "--font-sans": systemFont };
const round = { "--ui-radius": "0.5rem", "--card-radius": "1rem" };

// @lat: [[workspaces#Workspaces#Themes]]
export const themes = {
  default: { label: "NodePen", highlight: "#7bbfa5" },
  // Indigo and Clay are presets of NodePen's theme editor, which has no dark ones.
  indigo: {
    label: "Indigo",
    highlight: "#6366f1",
    light: {
      editor: { "--np-ink": "#312e81", "--np-canvas": "#eef2ff", "--np-grid-stroke": "#c7d2fe", "--np-node-fill": "#fde68a", "--np-wire-stroke": "#db2777" },
      app: { "--button": "#fde68a", "--button-ink": "#312e81", "--node-shadow": "#c7d2fe", "--ui-primary": "#4338ca" },
    },
    dark: {
      editor: {
        "--np-ink": "#e0e7ff", "--np-ink-muted": "#8b93d6", "--np-canvas": "#1a1840", "--np-surface": "#28255c", "--np-surface-muted": "#363278", "--np-surface-muted-2": "#443f94", "--np-surface-muted-3": "#5650b0",
        "--np-grid-stroke": "#2f2b6b", "--np-node-fill": "#6b4a10", "--np-wire-stroke": "#f472b6",
      },
      app: { "--button": "#fde68a", "--button-ink": "#312e81", "--node-shadow": "#443f94", "--ui-primary": "#a5b4fc" },
    },
  },
  clay: {
    label: "Clay",
    highlight: "#d9694c",
    light: {
      editor: {
        ...clayShape, "--np-canvas": "#f3ded3", "--np-surface": "#fff8f4", "--np-surface-muted": "#f0d3c5", "--np-ink": "#5a2a27", "--np-ink-muted": "#a5786f",
        "--np-accent": "#f2a58e", "--np-accent-strong": "#d9694c", "--np-grid-stroke": "#e6c0b0", "--np-wire-stroke": "#b5472f",
      },
      app: { ...round, "--button": "#f2a58e", "--button-ink": "#5a2a27", "--node-shadow": "#e6b3a0", "--ui-primary": "#a63f29" },
    },
    dark: {
      editor: {
        ...clayShape, "--np-canvas": "#271716", "--np-surface": "#3a2422", "--np-surface-muted": "#4d322e", "--np-surface-muted-2": "#61413b", "--np-surface-muted-3": "#775148", "--np-ink": "#f7e3da", "--np-ink-muted": "#b08f85",
        "--np-accent": "#a04c36", "--np-accent-strong": "#f2a58e", "--np-accent-ink": "#ffe1d6", "--np-grid-stroke": "#452b27", "--np-wire-stroke": "#f2a58e",
      },
      app: { ...round, "--button": "#f2a58e", "--button-ink": "#3a1a17", "--node-shadow": "#7a3d2e", "--ui-primary": "#f2a58e" },
    },
  },
  monotone: {
    label: "Monotone",
    highlight: "#8a8985",
    light: {
      editor: {
        ...monotoneShape, "--np-canvas": "#f7f6f3", "--np-surface": "#ffffff", "--np-surface-muted": "#f1f0ee", "--np-surface-muted-2": "#e3e2df", "--np-surface-muted-3": "#d3d1cb", "--np-ink": "#37352f", "--np-ink-muted": "#9b9a97",
        "--np-accent": "#dddbd6", "--np-accent-strong": "#787774", "--np-accent-ink": "#37352f", "--np-info": "#9b9a97", "--np-grid-stroke": "#e9e8e4", "--np-shadow-color": "rgba(55, 53, 47, 0.12)",
      },
      app: { ...sharp, "--button": "#37352f", "--button-ink": "#ffffff", "--node-shadow": "transparent", "--ui-primary": "#37352f" },
    },
    dark: {
      editor: {
        ...monotoneShape, "--np-canvas": "#191919", "--np-surface": "#242424", "--np-surface-muted": "#2f2f2f", "--np-surface-muted-2": "#3d3d3d", "--np-surface-muted-3": "#505050", "--np-ink": "#e6e6e4", "--np-ink-muted": "#8f8e8b",
        "--np-accent": "#4a4a48", "--np-accent-strong": "#9b9a97", "--np-accent-ink": "#e6e6e4", "--np-info": "#6f6e6b", "--np-grid-stroke": "#262626",
      },
      app: { ...sharp, "--button": "#e6e6e4", "--button-ink": "#191919", "--node-shadow": "transparent", "--ui-primary": "#e6e6e4" },
    },
  },
} satisfies Record<string, Theme>;

export type ThemeId = keyof typeof themes;
export const isThemeId = (value: unknown): value is ThemeId => typeof value === "string" && Object.hasOwn(themes, value);

const lookOf = (id: ThemeId, isDark: boolean) => (themes[id] as Theme)[isDark ? "dark" : "light"];

/** For the editor's page. Empty for the default theme. */
export const editorVariables = (id: ThemeId, isDark: boolean): Record<string, string> => lookOf(id, isDark)?.editor ?? {};

/** For an element of the app with the class `themed`, or null for the default theme. */
export function appVariables(id: ThemeId, isDark: boolean): Record<string, string> | null {
  const look = lookOf(id, isDark);
  return look ? { ...look.editor, ...look.app } : null;
}
