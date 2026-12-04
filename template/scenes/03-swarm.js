// 3D scene: 4,096 instanced cubes go from a flat wall, through a swirl, into a sphere.
// Positions are a closed-form function of beat progress and time, so any frame can be rendered directly.
import * as THREE from 'three';
import { ease, mix } from '@engine';

const SIDE = 64, N = SIDE * SIDE, GAP = 12, R = 340;

export default {
  id: 'swarm',
  title: '四千个方块',
  bg: '#07080c',
  transition: 'zoom',
  ambient: 'wind',
  post: { bloom: 0.6, vignette: 0.45, ca: 0.0015 },
  beats: [
    { dur: 1.6, notes: '四千个方块排成一面墙。', sfx: 'whoosh' },
    { dur: 3.0, notes: '它们离开原位，绕成一团，再收拢成一个球。', sfx: { name: 'riser', dur: 2.8 } },
    { dur: 1.2, notes: '少数几个亮起来：这就是我们要关注的部分。', sfx: { name: 'bell', freq: 784 } },
  ],
  create(ctx) {
    const cam = ctx.use3d({ fov: 30 });
    const rand = ctx.rand(7);

    ctx.world.add(new THREE.HemisphereLight('#b9c6ff', '#0b0b12', 0.9));
    const key = new THREE.DirectionalLight('#ffffff', 2.4); key.position.set(500, 800, 900); ctx.world.add(key);
    const rim = new THREE.PointLight('#ff8a4c', 1.6, 0, 0); rim.position.set(-900, -300, 500); ctx.world.add(rim);

    const geo = new THREE.BoxGeometry(8.5, 8.5, 8.5);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#dfe5f2', roughness: 0.42, metalness: 0.15 }), N);
    const hot = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#ff7a3d', emissive: '#ff6a2a', emissiveIntensity: 0 }), N);
    ctx.world.add(mesh, hot);

    const wall = [], sphere = [], swirl = [], phase = [], isHot = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      wall.push(new THREE.Vector3(((i % SIDE) - SIDE / 2 + 0.5) * GAP, (Math.floor(i / SIDE) - SIDE / 2 + 0.5) * GAP, 0));
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i;
      sphere.push(new THREE.Vector3(Math.cos(th) * r * R, y * R, Math.sin(th) * r * R));
      swirl.push(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(700));
      phase.push(rand() * Math.PI * 2);
      isHot.push(rand() < 0.035);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), hidden = new THREE.Vector3(0, 0, 0);

    const title = ctx.text('四千个方块，一个形状', { size: 52, weight: 600, x: -860, y: 470, reveal: 'rise' });
    const note = ctx.text('其中 [[3.5%]] 在发光', { size: 30, color: '#aab2c0', accent: '#ff9a5c', x: -860, y: 400, reveal: 'wipe' });

    return {
      update(s) {
        const a = s.k(1, 0, 1, ease.inOutCubic);
        const spin = s.t * 0.18 + a * 2.2;
        const lit = s.k(2);
        for (let i = 0; i < N; i++) {
          p.copy(wall[i]).lerp(sphere[i], a);
          const sw = Math.sin(Math.PI * a);
          p.addScaledVector(swirl[i], sw * 0.9);
          const ang = spin * (0.6 + 0.4 * a);
          const x = p.x * Math.cos(ang) - p.z * Math.sin(ang), z = p.x * Math.sin(ang) + p.z * Math.cos(ang);
          p.x = x; p.z = z;
          p.y += Math.sin(s.t * 1.3 + phase[i]) * 6 * (1 - a);
          e.set(phase[i] * a + s.t * 0.5 * sw, phase[i] * 0.7 * a, 0); q.setFromEuler(e);
          const k = isHot[i] ? 1 + 0.6 * lit : 1;
          sc.set(k, k, k);
          m4.compose(p, q, sc);
          if (isHot[i]) { hot.setMatrixAt(i, m4); m4.compose(hidden, q, sc.set(0, 0, 0)); mesh.setMatrixAt(i, m4); }
          else { mesh.setMatrixAt(i, m4); m4.compose(hidden, q, sc.set(0, 0, 0)); hot.setMatrixAt(i, m4); }
        }
        mesh.instanceMatrix.needsUpdate = true;
        hot.instanceMatrix.needsUpdate = true;
        hot.material.emissiveIntensity = 3.2 * lit;
        hot.material.color.set(lit > 0 ? '#ff7a3d' : '#dfe5f2');

        const d = ctx.dist * mix(1.25, 1.45, a);
        cam.position.set(Math.sin(s.t * 0.07) * 160, 90 + 60 * a, d);
        cam.lookAt(0, 0, 0);

        title.reveal = s.k(0, 0.2, 1, ease.linear);
        note.reveal = s.k(2, 0.1, 1, ease.linear);
        s.post.bloom = 0.6 + 0.5 * lit;
      },
    };
  },
};
