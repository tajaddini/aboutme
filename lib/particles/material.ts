import { NormalBlending, ShaderMaterial, type Texture } from 'three';
import { ATLAS_COLUMNS, ATLAS_ROWS } from './atlas';

const vertexShader = /* glsl */ `
attribute vec3 aColor;
attribute float aAlpha;
attribute float aSize;
attribute float aGlyph;

uniform float uPixelRatio;
uniform float uFocal;

varying vec3 vColor;
varying float vAlpha;
varying vec2 vCell;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPixelRatio * (uFocal / max(-mv.z, 1.0));
  if (aAlpha < 0.004 || gl_PointSize < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // outside the clip volume: culled
    gl_PointSize = 0.0;
  }
  float g = floor(aGlyph + 0.5);
  vCell = vec2(mod(g, ${ATLAS_COLUMNS.toFixed(1)}), floor(g / ${ATLAS_COLUMNS.toFixed(1)}));
  vColor = aColor;
  vAlpha = aAlpha;
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D uAtlas;

varying vec3 vColor;
varying float vAlpha;
varying vec2 vCell;

void main() {
  const vec2 grid = vec2(${ATLAS_COLUMNS.toFixed(1)}, ${ATLAS_ROWS.toFixed(1)});
  vec2 uv = vec2((vCell.x + gl_PointCoord.x) / grid.x, 1.0 - (vCell.y + gl_PointCoord.y) / grid.y);
  float a = texture2D(uAtlas, uv).a * vAlpha;
  if (a < 0.008) discard;
  gl_FragColor = vec4(vColor * a, a);
}
`;

/** One material for every digit: glyph atlas lookup, per-particle colour/alpha/size, premultiplied output. */
export function createDigitMaterial(atlas: Texture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlas },
      uPixelRatio: { value: 1 },
      uFocal: { value: 1 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: NormalBlending,
    premultipliedAlpha: true,
  });
}
