// The chart's lines and areas as native paths. Made in a task and kept (main.js, chart()): making
// them on every draw fills the memory all mods share.
import { PathBuilder } from "gpui-kit";
import { geometry } from "./week.js";

const area = (pts) => PathBuilder.fill().add_polygon(pts, true).build();

// The builder has no line join to choose and its miter shoots past a sharp corner, so every
// segment is its own stroke and every corner gets a dot as wide as the line.
function line(all, width) {
  const p = PathBuilder.stroke(width), r = 0.12;
  for (const pts of all) {
    for (let i = 1; i < pts.length; i++) p.move_to(pts[i - 1][0], pts[i - 1][1]).line_to(pts[i][0], pts[i][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = pts[i];
      p.move_to(x + r, y).arc_to(r, r, 0, false, true, x - r, y).arc_to(r, r, 0, false, true, x + r, y);
    }
  }
  return p.build();
}
function dashed(pts, width) {
  const p = PathBuilder.stroke(width).move_to(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) p.line_to(pts[i][0], pts[i][1]);
  return p.dash_array([6, 4]).build();
}

export function shapes(model, w, h) {
  const g = geometry(model, w, h);
  return {
    bands: g.bands.map((b) => (b ? area(b) : null)),
    seams: g.seams.length ? line(g.seams, 2) : null,
    top: g.top.length > 1 ? line([g.top], 2) : null,
    pace: dashed(g.pace, 1.5),
    forecast: g.forecast?.length > 1 ? dashed(g.forecast, 2) : null,
  };
}
