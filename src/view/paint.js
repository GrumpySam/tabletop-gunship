// The battlefield's shaders. Written for phones: light is worked out per corner, never per pixel, and a
// pixel does as little as possible. The engine's own materials cost several times as much.
import * as THREE from '../../vendor/three.module.js';
import { RIG_GLSL } from './rig.js';
export const LAMPS = 4, SUN = new THREE.Vector3(1.6, 2.1, 1.1).normalize(); // towards the light, in battlefield directions
const f = (n) => n.toFixed(4);
// How bright a surface facing n is. The same sum is used in the shaders and for lighting baked in advance.
export const light = (nx, ny, nz) => { const [sun, sky] = [2.5, 1.05]; return (sun * Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z) + sky * (0.63 + 0.37 * ny)) / Math.PI; };
export const PEAK = 1.4; // baked colours are stored as the square root of a share of this
// Your own side is told apart by blue. Everything else on the battlefield is grey, so twice as much blue as green is a mark that survives until the gunsight's
// last step, which turns it into a colour. It costs nothing more to draw, and brightness, which is read from the green, stays the same.
export const OURS = new THREE.Color(1, 1, 2);
// o: baked (colour and light already in the corners), ground, rock (ground with cliffs in it: the grain runs along them in layers), people, lit, rim, vcol, map, wave, color, opacity, clear, heat, inside, double
export function paint(clip, o) {
  const [sun, sky] = [2.5, 1.05], normals = o.lit || o.rim, uniforms = { ...clip, uTint: { value: new THREE.Color(o.color ?? 0xffffff) } }; if (o.map) { uniforms.uMap = { value: o.map }; if (o.wave) uniforms.uWave = { value: o.map.offset }; }
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexColors: !!o.vcol, transparent: !!o.clear, depthWrite: !o.clear, side: o.double ? THREE.DoubleSide : THREE.FrontSide,
    vertexShader: `${o.people ? RIG_GLSL : ''}
      ${o.baked ? 'attribute vec4 shade; varying highp vec3 vLeaf;' : ''} ${o.ground ? 'attribute float shine;' : ''} ${o.wave ? 'uniform vec2 uWave;' : ''}
      uniform mat4 uArea; uniform vec2 uHalf; uniform vec4 uLamp[${LAMPS}]; uniform float uReach[${LAMPS}]; uniform float uLit; uniform vec3 uGlow, uTint;
      varying vec3 vCol; varying vec2 vEdge; ${o.map ? 'varying vec2 vMap;' : ''} ${o.ground ? 'varying vec2 vGrit;' : ''}
      void main() {
        ${o.people ? 'mat4 rigM = rigMatrix(); vGone = rigGone(); vec4 p = vec4((rigM * vec4(position, 1.0)).xyz, 1.0); vec3 n = mat3(rigM) * normal;' : `vec4 p = vec4(position, 1.0); ${normals ? 'vec3 n = normal;' : ''}`}
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; ${normals ? 'n = mat3(instanceMatrix) * n;' : ''}
        #endif
        vec4 w = modelMatrix * p; vec3 at = (uArea * w).xyz; vEdge = at.xz / uHalf; gl_Position = projectionMatrix * viewMatrix * w;
        vCol = uTint;
        ${o.baked ? `vCol *= shade.rgb * shade.rgb * ${f(PEAK)}; vLeaf = vec3(p.x + p.y * 0.6, p.z + p.y * 0.8, 0.0) * (shade.a < 0.75 ? 0.085 : 0.036); vLeaf.z = shade.a;` : ''} ${o.vcol ? 'vCol *= color;' : ''} ${o.ground ? `vCol *= shine; vGrit = (p.xz${o.rock ? ' + p.y * vec2(2.6, 3.1)' : ''}) * 0.014;` : ''}
        #ifdef USE_INSTANCING_COLOR
          vCol *= instanceColor;
        #endif
        ${normals ? 'n = normalize(mat3(modelMatrix) * n);' : ''}
        ${o.lit ? `{ vec3 b = normalize(mat3(uArea) * n); vCol *= (${f(sun / Math.PI)} * max(0.0, dot(b, vec3(${f(SUN.x)}, ${f(SUN.y)}, ${f(SUN.z)}))) + ${f(sky / Math.PI)} * (0.63 + 0.37 * b.y)); }` : ''}
        ${o.rim ? `vCol *= (0.5 + 0.5 * abs(dot(n, normalize(cameraPosition - w.xyz)))) * ${o.people ? '4.2' : '2.4'};` : ''}
        ${o.clear ? '' : `if (uLit > 0.0) { float s = 0.0; for (int i = 0; i < ${LAMPS}; i++) { vec3 to = (uLamp[i].xyz - at) / uReach[i]; float d = dot(to, to); s += uLamp[i].w * max(0.0, 1.0 - d) / (1.0 + 7.0 * d); } vCol += vCol * uGlow * s * 0.8; }`}
        ${o.map ? `vMap = uv${o.wave ? ' * vec2(22.0, 11.5) + uWave' : ''};` : ''}
      }`,
    fragmentShader: `precision mediump float; varying vec3 vCol; varying highp vec2 vEdge; ${o.map ? 'varying highp vec2 vMap; uniform sampler2D uMap;' : ''} ${o.ground ? 'varying highp vec2 vGrit; uniform sampler2D uNoise;' : ''} ${o.baked ? 'varying highp vec3 vLeaf; uniform sampler2D uNoise;' : ''} ${o.people ? 'varying float vGone;' : ''} ${clip.uFade.value > 0 ? 'uniform float uFade;' : ''}
      void main() {
        ${o.people ? 'if (vGone > 0.5) discard;' : ''} ${o.inside ? '' : 'if (max(abs(vEdge.x), abs(vEdge.y)) > 1.0) discard;'}
        ${!o.inside && clip.uFade.value > 0 ? 'if ((1.0 - max(abs(vEdge.x), abs(vEdge.y))) / uFade < fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard;' : ''}
        vec4 c = vec4(vCol, ${f(o.opacity ?? 1)}); ${o.map ? 'c *= texture2D(uMap, vMap);' : ''} ${o.heat ? 'c.a *= smoothstep(0.02, 0.4, vCol.r);' : ''}
        ${o.ground ? 'vec3 g = texture2D(uNoise, vGrit).rgb; c.rgb *= 0.77 + 0.26 * g.r + 0.24 * g.b;' : ''}
        ${o.baked ? 'if (vLeaf.z > 0.1) c.rgb *= 1.0 + vLeaf.z * (1.4 * texture2D(uNoise, vLeaf.xy).r - 0.7);' : '' /* leaves and ears of grain: one lookup, and only on plants */}
        gl_FragColor = c;
        #include <colorspace_fragment>
      }`,
  });
  return mat;
}
