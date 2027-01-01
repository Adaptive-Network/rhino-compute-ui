// How the app and the editor look: a preset, and what a user changed about it. The variables are NodePen's own (its lat.md/theme.md), so an editor takes them as they are.
// main.css gives the app around the editor the same colours. A variable that is left out keeps NodePen's default.

type Variables = Record<`--np-${string}`, string>;
/** The app's main button, the shadow under its cards, and its links. */
type AppVariables = { "--button": string; "--button-ink": string; "--node-shadow": string; "--ui-primary": string } & Partial<Record<"--ui-radius" | "--card-radius" | "--font-sans", string>>;
type Look = { editor: Variables; app: AppVariables };
/** `highlight` colours the 3D preview and the sample's group, which NodePen takes from data instead of variables. */
type Preset = { label: string; highlight: string } & ({ light: Look; dark: Look } | { light?: undefined; dark?: undefined });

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
} satisfies Record<string, Preset>;

export type ThemeId = keyof typeof themes;
export const isThemeId = (value: unknown): value is ThemeId => typeof value === "string" && Object.hasOwn(themes, value);

/** What a user can colour, in the order of the form. */
export const COLORS = { canvas: "Canvas", panels: "Panels", nodes: "Nodes", text: "Text and outlines", wires: "Wires", buttons: "Buttons" };
export type ColorName = keyof typeof COLORS;
/** As `#rrggbb`. Colours that are left out are the preset's. */
export type Colors = Partial<Record<ColorName, string>>;
/** A user's own theme. Light and dark have their own colours, and `corners` is in pixels. */
export type Theme = { preset: ThemeId; light?: Colors; dark?: Colors; corners?: number };
export const MAX_CORNERS = 24;
/** A workspace has a preset, or the theme of the user it belongs to. */
export type WorkspaceTheme = ThemeId | "user";
export const resolveTheme = (theme: WorkspaceTheme, own: Theme): Theme => (theme === "user" ? own : { preset: theme });

/** The look without a theme, which NodePen and main.css have by themselves. Needed to change a part of it, and inside another theme. */
const plain = { "--ui-radius": "0.3rem", "--card-radius": "0.5rem", "--font-sans": "Barlow, ui-sans-serif, system-ui, sans-serif" };
const nodePen: Record<"light" | "dark", Look> = {
  light: {
    editor: { "--np-canvas": "#eff2f2", "--np-surface": "#ffffff", "--np-ink": "#414141" },
    app: { "--button": "#98e2c6", "--button-ink": "#1c2120", "--node-shadow": "#98e2c6", "--ui-primary": "#2f7d62", ...plain },
  },
  dark: {
    editor: { "--np-canvas": "#1c2120", "--np-surface": "#2b3130", "--np-ink": "#e4e9e7" },
    app: { "--button": "#7bbfa5", "--button-ink": "#1c2120", "--node-shadow": "#266450", "--ui-primary": "#98e2c6", ...plain },
  },
};
const presetLook = (id: ThemeId, isDark: boolean): Look => (themes[id] as Preset)[isDark ? "dark" : "light"] ?? nodePen[isDark ? "dark" : "light"];

/** Every colour of a theme, those of its preset included. */
export function colorsOf({ preset, ...own }: Theme, isDark: boolean): Required<Colors> {
  const { editor, app } = presetLook(preset, isDark);
  const base = {
    canvas: editor["--np-canvas"]!, panels: editor["--np-surface"] ?? "#ffffff", text: editor["--np-ink"]!, buttons: app["--button"],
    nodes: editor["--np-node-fill"] ?? editor["--np-surface"] ?? "#ffffff", wires: editor["--np-wire-stroke"] ?? editor["--np-ink"]!,
  };
  const changed = own[isDark ? "dark" : "light"] ?? {};
  // In NodePen, nodes follow the panels and wires the text, until they get a colour of their own.
  if (changed.panels && !editor["--np-node-fill"]) base.nodes = changed.panels;
  if (changed.text && !editor["--np-wire-stroke"]) base.wires = changed.text;
  return { ...base, ...changed };
}

const luminance = (color: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** From 1 to 21, as WCAG defines it. Text needs 4.5 to be easy to read. */
export function contrast(a: string, b: string) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}
const inkOn = (color: string) => (contrast(color, "#1c2120") >= contrast(color, "#ffffff") ? "#1c2120" : "#ffffff");
const mix = (color: string, percent: number, into: string) => `color-mix(in oklab, ${color} ${percent}%, ${into})`;

/** A preset with the user's changes. The shades that go with a changed colour are mixed from it. */
// @lat: [[accounts#Accounts#A theme for each user]]
function lookOf(theme: Theme, isDark: boolean): Look | null {
  const changed = theme[isDark ? "dark" : "light"] ?? {};
  const { corners } = theme;
  if (!Object.keys(changed).length && corners === undefined) return (themes[theme.preset] as Preset)[isDark ? "dark" : "light"] ?? null;
  const { canvas, panels, text } = colorsOf(theme, isDark);
  const base = presetLook(theme.preset, isDark);
  const editor: Variables = { ...base.editor };
  const app = { ...base.app };
  if (changed.canvas) Object.assign(editor, { "--np-canvas": canvas });
  if (changed.canvas || changed.text) Object.assign(editor, { "--np-grid-stroke": mix(text, 12, canvas) });
  if (changed.panels) Object.assign(editor, { "--np-surface": panels });
  if (changed.text) Object.assign(editor, { "--np-ink": text });
  if (changed.panels || changed.text) {
    Object.assign(editor, { "--np-ink-muted": mix(text, 55, panels), "--np-surface-muted": mix(text, 10, panels), "--np-surface-muted-2": mix(text, 18, panels), "--np-surface-muted-3": mix(text, 26, panels) });
    app["--ui-primary"] = text;
  }
  if (changed.nodes) editor["--np-node-fill"] = changed.nodes;
  if (changed.wires) editor["--np-wire-stroke"] = changed.wires;
  if (changed.buttons) Object.assign(app, { "--button": changed.buttons, "--button-ink": inkOn(changed.buttons), "--node-shadow": mix(changed.buttons, 60, canvas) });
  if (corners !== undefined) {
    const [large, small] = [`${corners}px`, `${Math.round(corners / 2)}px`];
    Object.assign(editor, {
      "--np-node-radius": large, "--np-node-label-radius": small, "--np-control-radius": small, "--np-group-radius": large, "--np-sidebar-radius": large, "--np-menu-radius": large,
      "--np-dialog-radius": large, "--np-model-radius": large, "--np-model-preview-radius": small, "--np-field-radius": small,
    });
    Object.assign(app, { "--card-radius": large, "--ui-radius": `${corners / 32}rem` });
  }
  return { editor, app };
}

export const highlightOf = (theme: Theme, isDark: boolean) => theme[isDark ? "dark" : "light"]?.buttons ?? themes[theme.preset].highlight;

/** For the editor's page. Empty when it is NodePen's default. */
export const editorVariables = (theme: Theme, isDark: boolean): Record<string, string> => lookOf(theme, isDark)?.editor ?? {};

/** For the whole page, with the class `themed`, or null for the app's default. */
export function appVariables(theme: Theme, isDark: boolean): Record<string, string> | null {
  const look = lookOf(theme, isDark);
  return look ? { ...look.editor, ...look.app } : null;
}

/** For an element inside a page that can have another theme, whose variables must not shine through. */
export function nestedVariables(theme: Theme, isDark: boolean): Record<string, string> {
  const names = Object.values(themes).flatMap((preset) => ("light" in preset ? Object.keys({ ...preset.light.editor, ...preset.dark.editor }) : []));
  const { editor, app } = nodePen[isDark ? "dark" : "light"];
  return { ...Object.fromEntries(names.map((name) => [name, "initial"])), ...editor, ...app, ...appVariables(theme, isDark) };
}
