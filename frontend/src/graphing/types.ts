export type GraphMode = "2d" | "3d";

export type ExpressionKind =
  | "explicit_2d"     // y = f(x) or f(x)
  | "implicit_2d"     // F(x, y) = 0
  | "inequality_2d"   // y > f(x), y <= f(x)
  | "polar_2d"        // r = f(theta)
  | "parametric_2d"   // (f(t), g(t))
  | "surface_3d"      // z = f(x, y)
  | "implicit_3d"     // F(x, y, z) = 0
  | "parametric_3d"   // (f(t), g(t), h(t))
  | "vector_field_2d" // [Fx(x,y), Fy(x,y)]
  | "vector_field_3d" // [Fx(x,y,z), Fy(x,y,z), Fz(x,y,z)]
  | "invalid";

export interface SliderParam {
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
  playing: boolean;
  loop: boolean;
  reverse: boolean;
  speed: number;
}

export interface GraphExpression {
  id: string;
  label: string;
  raw: string;
  visible: boolean;
  color: string;
  lineWidth: number;
  opacity: number;
  dashed: boolean;
  wireframe: boolean;
  resolution: number;
  domainMin: number;
  domainMax: number;
  group?: string;
}

export interface DataTablePoint {
  x: number;
  y: number;
}

export interface GraphDataTable {
  id: string;
  name: string;
  visible: boolean;
  color: string;
  showLine: boolean;
  showRegression: boolean;
  points: DataTablePoint[];
}

export interface Viewport2DConfig {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface GraphSettings {
  showGrid: boolean;
  showAxes: boolean;
  showLabels: boolean;
  showLegend: boolean;
  showTangentAt: number | null;
  shadeIntegral: { exprId: string; a: number; b: number } | null;
  viewport2D: Viewport2DConfig;
  range3D: number;
  surfacePalette: "viridis" | "prism" | "thermal" | "solid";
}

export interface GraphProject {
  schemaVersion: string;
  id: string;
  name: string;
  expressions: GraphExpression[];
  sliders: SliderParam[];
  tables: GraphDataTable[];
  settings: GraphSettings;
}

export const GRAPH_PALETTE = [
  "#38bdf8",
  "#f472b6",
  "#a855f7",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
  "#14b8a6",
  "#eab308",
];
