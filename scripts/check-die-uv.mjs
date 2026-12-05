import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const source = readFileSync(new URL('../components/sections/skills/dieScene.ts', import.meta.url), 'utf8');
const geometry = new RoundedBoxGeometry(1.5, 1.5, 1.5, 6, 0.16);
const position = geometry.getAttribute('position');
const uv = geometry.getAttribute('uv');
for (const id of ['data', 'office', 'consulting', 'english', 'development', 'design']) {
  const match = source.match(new RegExp(`${id}: \\{ slot: \\d+, normal: \\[([^\\]]+)\\], up: \\[([^\\]]+)\\]`));
  assert.ok(match, `missing ${id} geometry`);
  const normal = new Vector3(...match[1].split(',').map(Number));
  const up = new Vector3(...match[2].split(',').map(Number));
  let verified = false;
  for (let i = 0; i < position.count; i += 3) {
    const p = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(position, i + j));
    if (!p.every((v) => Math.abs(v.dot(normal) - 0.75) < 1e-5)) continue;
    const du1 = uv.getX(i + 1) - uv.getX(i), dv1 = uv.getY(i + 1) - uv.getY(i);
    const du2 = uv.getX(i + 2) - uv.getX(i), dv2 = uv.getY(i + 2) - uv.getY(i);
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-8) continue;
    const dv = p[2].clone().sub(p[0]).multiplyScalar(du1).sub(p[1].clone().sub(p[0]).multiplyScalar(du2)).divideScalar(det).normalize();
    assert.ok(dv.dot(up) > 0.999, `${id} title tangent disagrees with UV v`);
    verified = true;
    break;
  }
  assert.ok(verified, `no flat triangle found for ${id}`);
}
geometry.dispose();
console.log('All six die face up tangents match the flat-face UVs.');
