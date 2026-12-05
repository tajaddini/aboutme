import { PALETTE } from '../palette';
import type { Formation, FrameContext, LayoutContext, ParticleBuffers } from '../types';
import { clamp01, easeInOutCubic, smoothstep } from '../util';
import { buildLaptop, LAPTOP, LID_OPEN, type LaptopPoints, posedBounds, VIEW } from './laptop/model';
import { centredRect } from './shape';

/**
 * Work: the closed laptop (a wide, thin slab) turns into a 3/4 view of the machine, the lid swings
 * open ~110° and the screen comes up in golden crest. Body parts are mallard with bright edges.
 * Slow idle float afterwards; no pointer interaction. In the stacked (portrait) layout the laptop
 * recedes — dimmer and smaller — once the deck has taken over.
 */
export function createWorkFormation(): Formation {
  let model: LaptopPoints | null = null;
  let scale = 1;
  let tx = 0;
  let ty = 0;
  /** Seconds since the funnel delivered the particles; -1 while it is still in flight. */
  let settledAt = -1;
  /** Eased 0..1 recede of the portrait layout. */
  let recede = 0;
  let fieldsDirty = true;
  let lastFields = -1;

  const off = PALETTE.mallardDeep;

  return {
    id: 'work',

    layout(ctx: LayoutContext, out: ParticleBuffers) {
      const rect = ctx.anchor('work-laptop') ?? centredRect(ctx, 0.46, 0.62);
      model = buildLaptop(ctx.count, ctx.random);
      const box = posedBounds(VIEW.pitch, VIEW.yaw);
      scale = Math.min((rect.width * 0.97) / box.w, (rect.height * 0.95) / box.h);
      tx = rect.cx - box.cx * scale;
      ty = rect.cy - box.cy * scale;
      fieldsDirty = true;
      lastFields = -1;
      // Park everything on the closed slab until the first update writes the real pose.
      for (let i = 0; i < out.count; i++) out.alpha[i] = 0;
    },

    update(frame: FrameContext, out: ParticleBuffers): boolean {
      const m = model;
      if (!m) return false;
      const { time, reducedMotion } = frame;
      if (frame.arrival >= 1) {
        if (settledAt < 0) settledAt = time;
      } else {
        settledAt = -1;
      }

      const t = reducedMotion ? 9 : settledAt < 0 ? 0 : time - settledAt;
      const tilt = easeInOutCubic(clamp01((t - 0.05) / 0.6));
      const openK = clamp01((t - 0.1) / 0.85);
      // easeOutBack: the lid arrives with a little weight, then settles.
      const back = 1 + 2.70158 * (openK - 1) ** 3 + 1.70158 * (openK - 1) ** 2;
      const theta = LID_OPEN * back;
      // The screen warms up as the lid finishes opening, row by row from the hinge up.
      const power = clamp01((t - 0.48) / 0.5);
      const flicker = 0.86 + 0.14 * Math.sin(t * 47) * Math.sin(t * 13);
      const settle = smoothstep(1.2, 2.2, t);

      const compact = frame.state.compact === true;
      const target = compact ? smoothstep(1.6, 2.5, t) : 0;
      recede = reducedMotion ? target : recede + (target - recede) * Math.min(1, frame.dt * 3.2);
      if (recede < 0.002) recede = 0;

      const a =
        VIEW.closedPitch + (VIEW.pitch - VIEW.closedPitch) * tilt + Math.sin(time * 0.37) * 0.014 * settle;
      const b = VIEW.yaw * tilt + Math.sin(time * 0.29 + 1.7) * 0.022 * settle;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const cb = Math.cos(b);
      const sb = Math.sin(b);
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      const sc = scale * (1 - 0.2 * recede);
      const dim = 1 - 0.62 * recede;
      const cx = tx;
      const cy = ty + Math.sin(time * 0.55) * 3.4 * settle + recede * 46;

      const writingFields = fieldsDirty || t < 2.6 || Math.abs(recede - lastFields) > 0.004;
      if (writingFields) {
        for (let i = 0; i < out.count; i++) {
          const i3 = i * 3;
          const sv = m.screenV[i];
          const pv = sv < 0 ? 1 : clamp01((power - sv * 0.5) / 0.5);
          if (sv < 0) {
            out.color[i3] = m.color[i3];
            out.color[i3 + 1] = m.color[i3 + 1];
            out.color[i3 + 2] = m.color[i3 + 2];
            out.alpha[i] = m.alpha[i] * dim;
          } else {
            out.color[i3] = off[0] + (m.color[i3] - off[0]) * pv;
            out.color[i3 + 1] = off[1] + (m.color[i3 + 1] - off[1]) * pv;
            out.color[i3 + 2] = off[2] + (m.color[i3 + 2] - off[2]) * pv;
            out.alpha[i] = m.alpha[i] * (0.05 + 0.95 * pv) * (pv < 0.98 ? flicker : 1) * dim;
          }
          out.size[i] = m.size[i] * sc;
          out.glyph[i] = m.glyph[i];
        }
        lastFields = recede;
        fieldsDirty = false;
      }

      const pos = out.position;
      for (let i = 0; i < out.count; i++) {
        const i3 = i * 3;
        const px = m.x[i];
        const py = m.y[i];
        const pz = m.z[i];
        let ly = py;
        let lz = pz;
        if (m.part[i] === 1) {
          // Lid frame -> base frame, rotating about the hinge.
          ly = LAPTOP.hingeY + py * ct + pz * st;
          lz = -py * st + pz * ct;
        }
        const y1 = ly * ca - lz * sa;
        const z1 = ly * sa + lz * ca;
        pos[i3] = (px * cb + z1 * sb) * sc + cx;
        pos[i3 + 1] = y1 * sc + cy;
        pos[i3 + 2] = (-px * sb + z1 * cb) * sc;
      }

      return !reducedMotion;
    },
  };
}
