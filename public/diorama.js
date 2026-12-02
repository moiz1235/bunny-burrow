"use strict";

const BurrowDiorama = (() => {
  const themes = {
    garden: { grass: 0x427451, dirt: 0x84614b, hedge: 0x2c6347, bloom: 0xf5cf92, sky: 0xb9ccff, earth: 0x342737, water: 0x246d78 },
    river: { grass: 0x3a7166, dirt: 0x6c6071, hedge: 0x22615a, bloom: 0xa3ffe8, sky: 0x94c7ff, earth: 0x29364a, water: 0x145b70 },
    orchard: { grass: 0x526454, dirt: 0x90605a, hedge: 0x62415c, bloom: 0xff9dbc, sky: 0xd5bafa, earth: 0x403047, water: 0x2c657f },
  };

  function scene(canvas, contextChanged) {
    const T = THREE;
    const renderer = new T.WebGLRenderer({
      canvas, alpha: true, antialias: true, powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.27;

    const world = new T.Scene();
    const camera = new T.OrthographicCamera(-7, 7, 5, -5, .1, 70);
    const sky = new T.HemisphereLight(0xd6deff, 0xa67c72, 1.45);
    const moon = new T.DirectionalLight(0xc7d5ff, 2.7);
    moon.position.set(-4, 10, -6);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1536, 1536);
    Object.assign(moon.shadow.camera, { left: -10, right: 10, top: 9, bottom: -9, near: 1, far: 28 });
    moon.shadow.bias = -.00018;
    moon.shadow.normalBias = .022;
    const rim = new T.DirectionalLight(0xffba9b, 1.2);
    rim.position.set(5, 3, 6);
    world.add(sky, moon, rim);

    const geometry = {
      box: new T.BoxGeometry(1, 1, 1),
      ball: new T.SphereGeometry(1, 16, 12),
      shrub: new T.IcosahedronGeometry(1, 1),
      stone: new T.DodecahedronGeometry(1, 0),
      cone: new T.ConeGeometry(1, 1, 9),
      log: new T.CylinderGeometry(.83, 1, 1, 9),
      leaf: new T.SphereGeometry(1, 8, 5),
    };
    const picking = new T.Raycaster();
    const floor = new T.Plane(new T.Vector3(0, 1, 0), -.045);
    const hit = new T.Vector3();
    const mouse = new T.Vector2();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const rot = { down: 0, right: Math.PI / 2, up: Math.PI, left: -Math.PI / 2 };
    const waterClock = { value: 0 };

    const glowImage = document.createElement("canvas");
    glowImage.width = glowImage.height = 64;
    const glowContext = glowImage.getContext("2d");
    const gradient = glowContext.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(.17, "rgba(255,255,255,.72)");
    gradient.addColorStop(.43, "rgba(255,255,255,.13)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    glowContext.fillStyle = gradient;
    glowContext.fillRect(0, 0, 64, 64);
    const glowTexture = new T.CanvasTexture(glowImage);

    const grainImage = document.createElement("canvas");
    grainImage.width = grainImage.height = 64;
    const grainContext = grainImage.getContext("2d");
    const grain = grainContext.createImageData(64, 64);
    for (let i = 0; i < grain.data.length; i += 4) {
      const value = 168 + Math.floor(random(i) * 87);
      grain.data.set([value, value, value, 255], i);
    }
    grainContext.putImageData(grain, 0, 0);
    const grainTexture = new T.CanvasTexture(grainImage);
    grainTexture.wrapS = grainTexture.wrapT = T.RepeatWrapping;
    grainTexture.colorSpace = T.SRGBColorSpace;

    let group, materials, level, before, state, when, rabbit, foxes, carrots, refills, trails, particles;
    let sound, soundCenter, water, hover, alerts, heading, hovering = -1;
    let active = false;
    let resized = true;
    let dirty = true;
    const sizeObserver = new ResizeObserver(() => { resized = true; });
    sizeObserver.observe(canvas);

    function random(seed) {
      const value = Math.sin(seed * 78.233 + 12.9898) * 43758.5453;
      return value - Math.floor(value);
    }

    function surface(color, props = {}) {
      const material = new T.MeshStandardMaterial({ color, roughness: .8, ...props });
      materials.push(material);
      return material;
    }

    function basic(color, props = {}) {
      const material = new T.MeshBasicMaterial({ color, ...props });
      materials.push(material);
      return material;
    }

    function mesh(parent, shape, material, x, y, z, sx, sy, sz) {
      const object = new T.Mesh(geometry[shape], material);
      object.position.set(x, y, z);
      object.scale.set(sx, sy, sz);
      object.castShadow = true;
      object.receiveShadow = true;
      parent.add(object);
      return object;
    }

    function place(pos) {
      return [pos % level.width - (level.width - 1) / 2, Math.floor(pos / level.width) - (level.height - 1) / 2];
    }

    function staticMeshes() {
      const batches = new Map();
      const object = new T.Object3D();
      const color = new T.Color();

      function add(shape, base, position, scale, turns = [0, 0, 0], brightness = 1, textured = false) {
        const key = shape + (textured ? "-grain" : "");
        if (!batches.has(key)) batches.set(key, { shape, textured, items: [] });
        object.position.set(...position);
        object.scale.set(...scale);
        object.rotation.set(...turns);
        object.updateMatrix();
        color.set(base).multiplyScalar(brightness);
        batches.get(key).items.push({ matrix: object.matrix.clone(), color: color.clone() });
      }

      function flush() {
        for (const { shape, textured, items } of batches.values()) {
          const material = surface(0xffffff, textured ? { map: grainTexture, roughness: .96 } : {});
          const layer = new T.InstancedMesh(geometry[shape], material, items.length);
          items.forEach(({ matrix, color }, i) => {
            layer.setMatrixAt(i, matrix);
            layer.setColorAt(i, color);
          });
          layer.castShadow = true;
          layer.receiveShadow = true;
          group.add(layer);
        }
      }
      return { add, flush };
    }

    function buildTerrain(theme) {
      const { add, flush } = staticMeshes();
      const waterMaterial = surface(theme.water, { roughness: .53, metalness: .13, emissive: theme.water, emissiveIntensity: .09 });
      waterMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.flow = waterClock;
        shader.vertexShader = "varying vec3 ripplePosition;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nripplePosition = (modelMatrix * vec4(transformed, 1.0)).xyz;",
        );
        shader.fragmentShader = "uniform float flow;\nvarying vec3 ripplePosition;\n" + shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float swell = sin(ripplePosition.z * 24.0 - flow * 2.9 + sin(ripplePosition.x * 13.0 + flow) * 1.7);
          float glimmer = pow(max(0.0, swell), 9.0);
          float crosswave = sin(ripplePosition.x * 25.0 + ripplePosition.z * 10.0 + flow * 1.1);
          diffuseColor.rgb *= 0.70 + swell * 0.16 + crosswave * 0.12;
          diffuseColor.rgb += vec3(0.03, 0.13, 0.16) * glimmer;`,
        );
      };
      const glint = basic(0x96ebee, { transparent: true, opacity: .48 });
      water = [];
      const w = level.width;
      const d = level.height;
      add("box", theme.earth, [0, -.36, 0], [w + .02, .52, d + .02], [0, 0, 0], .76, true);
      add("box", theme.earth, [0, -.65, 0], [w - .28, .14, d - .28]);
      add("box", theme.earth, [0, -.75, 0], [w - .56, .12, d - .56], [0, 0, 0], .53);

      [...level.cells].forEach((kind, pos) => {
        const [x, z] = place(pos);
        const rng = (n) => random(pos * 61 + n);
        const grass = "gBo#".includes(kind);
        const outskirts = Math.abs(x) > w / 2 - 1 || Math.abs(z) > d / 2 - 1;
        const color = grass ? theme.grass : theme.dirt;
        if (kind === "~") {
          mesh(group, "box", waterMaterial, x, -.055, z, 1.005, .11, 1.005).castShadow = false;
          for (let i = 0; i < 3; i++) {
            const offset = rng(i) - .5;
            const wave = mesh(group, "box", glint, x, .009, z + offset * .8, .45 - i * .095, .006, .014);
            wave.castShadow = false;
            water.push({ wave, x, phase: rng(i + 8) * Math.PI * 2 });
          }
          return;
        }

        add("box", color, [x, -.07, z], [.982, .18, .982], [0, 0, 0], .76 + rng(1) * .35, true);
        if (kind === "#") {
          const tree = outskirts && z < d / 2 - 1.4 && rng(10) > .51;
          const size = tree ? .66 + rng(8) * .4 : .36 + rng(8) * .22;
          if (tree) add("log", 0x62423d, [x, size * .56, z], [.13, size * 1.07, .13], [0, 0, .12]);
          for (let i = 0; i < 4; i++) {
            const angle = i * Math.PI / 2 + rng(2);
            const offset = i === 3 ? 0 : .24;
            const y = tree ? 1.02 + i * .15 : .31 + i * .05;
            add("shrub", theme.hedge, [x + Math.cos(angle) * offset, y, z + Math.sin(angle) * offset],
              [size * (.55 + rng(i) * .25), size * .72, size * .63],
              [0, angle, rng(i + 4)], .76 + rng(i + 15) * .7);
          }
          if (rng(18) < .42) {
            for (let i = 0; i < 3; i++) {
              add("stone", theme.earth, [x + rng(i + 3) * .8 - .4, .09, z + .33], [.17, .13, .15], [0, i, .2], 1.7);
            }
          }
        } else if (grass) {
          for (let i = 0; i < 10; i++) {
            const gx = x + rng(i + 2) * .87 - .43;
            const gz = z + rng(i + 20) * .87 - .43;
            const size = .12 + rng(i + 32) * .16;
            add("cone", theme.grass, [gx, size * .43, gz], [.016, size, .027], [rng(i + 7) * .6, i, .26], .88 + rng(i + 12) * .65);
            if (i === 3 && rng(29) > .46) {
              add("leaf", theme.bloom, [gx, size * .9, gz], [.043, .025, .042], [0, i, 0], .88);
            }
          }
        } else {
          for (let i = 0; i < (kind === ":" ? 14 : 4); i++) {
            const size = .027 + rng(i + 32) * (kind === ":" ? .068 : .035);
            add("stone", kind === ":" ? 0xc5a491 : color,
              [x + rng(i + 3) * .86 - .43, size * .24, z + rng(i + 20) * .86 - .43],
              [size, size * .46, size * .8], [0, i, .2], .68 + rng(i + 4) * .5);
          }
        }
        if ("Bo".includes(kind)) {
          const isHome = kind === "B";
          add("shrub", 0x51423e, [x, .12, z + .17], [.43, .29, .28]);
          add("ball", 0x1d1823, [x, .15, z + .37], [.29, .21, .07]);
          for (let i = 0; i <= 6; i++) {
            const angle = i * Math.PI / 6;
            add("stone", isHome ? 0x886a54 : 0xa29597,
              [x + Math.cos(angle) * .32, .105 + Math.sin(angle) * .21, z + .385], [.095, .083, .083],
              [0, i, angle], .8 + rng(i) * .35);
          }
          add("ball", isHome ? 0xffc373 : 0x9cdec6, [x, .365, z + .39], [.037, .039, .03]);
        }
      });
      flush();
    }

    function creature(isRabbit) {
      const figure = new T.Group();
      figure.scale.setScalar(isRabbit ? 1.14 : 1.1);
      const coat = surface(isRabbit ? 0xf9e6d0 : 0xec7a3e, { roughness: .64 });
      const white = surface(0xffeddd);
      const ear = surface(isRabbit ? 0xe38d9b : 0x9b4632);
      const foot = surface(isRabbit ? 0xd1b7ab : 0x71372d);
      const eye = surface(0x1f1524, { roughness: .32 });
      const nose = surface(isRabbit ? 0x9a596c : 0x1d1720);
      const m = (shape, material, ...transform) => mesh(figure, shape, material, ...transform);

      if (isRabbit) {
        m("ball", coat, 0, .27, -.1, .24, .27, .31);
        m("ball", white, 0, .43, .117, .219, .198, .191);
        m("ball", white, 0, .27, -.37, .115, .11, .102);
        m("ball", coat, 0, .36, .258, .116, .087, .063);
        m("ball", nose, 0, .401, .312, .037, .023, .019);
      } else {
        m("ball", coat, 0, .30, -.05, .20, .183, .37);
        m("ball", coat, 0, .45, .19, .207, .177, .197);
        m("ball", white, 0, .37, .28, .153, .084, .145);
        m("ball", coat, 0, .419, .30, .104, .075, .125);
        m("ball", nose, 0, .415, .421, .039, .033, .034);
        m("ball", coat, .12, .32, -.429, .117, .128, .252).rotation.y = -.38;
        m("ball", white, .22, .33, -.584, .089, .098, .106).rotation.y = -.46;
      }
      for (const side of [-1, 1]) {
        if (isRabbit) {
          m("ball", coat, side * .13, .678, .097, .071, .225, .065).rotation.z = -side * .22;
          m("ball", ear, side * .143, .708, .148, .04, .166, .024).rotation.z = -side * .22;
        } else {
          m("cone", coat, side * .13, .627, .156, .099, .232, .083).rotation.z = -side * .22;
          m("cone", ear, side * .134, .639, .208, .051, .13, .033).rotation.z = -side * .22;
        }
        m("ball", eye, side * .126, isRabbit ? .471 : .467, .265, .038, .043, .024);
        m("ball", white, side * .122, .488, .285, .011, .012, .008);
        m("ball", foot, side * .133, .12, .19, .071, .11, .083);
        m("ball", foot, side * .139, .118, -.19, .081, .108, .129);
      }
      group.add(figure);
      return figure;
    }

    function aura(parent, texture, color, x, y, z, scale) {
      const material = basic(color, { map: texture, transparent: true, depthWrite: false, opacity: .78 });
      const plane = new T.PlaneGeometry(1, 1);
      const sprite = new T.Mesh(plane, material);
      sprite.userData.temporaryGeometry = true;
      sprite.position.set(x, y, z);
      sprite.scale.setScalar(scale);
      parent.add(sprite);
      return sprite;
    }

    function buildProps(theme) {
      const orange = surface(0xff9a31, { emissive: 0xff801c, emissiveIntensity: .19, roughness: .43 });
      const leaves = surface(0x8cc25a);
      carrots = level.carrots.map((pos) => {
        const g = new T.Group();
        const [x, z] = place(pos);
        g.position.set(x, .24, z);
        const body = mesh(g, "cone", orange, 0, .08, 0, .145, .47, .145);
        body.rotation.set(Math.PI, 0, -.23);
        for (let i = 0; i < 3; i++) {
          mesh(g, "leaf", leaves, .015 + (i - 1) * .073, .38, 0, .037, .13, .029).rotation.z = (1 - i) * .58;
        }
        const glow = aura(group, glowTexture, 0xffbf51, x, .31, z, 1.02);
        group.add(g);
        return { pos, g, glow };
      });
      const mint = surface(0xa1eed0, { emissive: 0x6feabd, emissiveIntensity: .61 });
      refills = level.refills.map((pos) => {
        const [x, z] = place(pos);
        const figure = new T.Group();
        mesh(figure, "box", mint, 0, 0, 0, .28, .085, .08);
        mesh(figure, "box", mint, 0, 0, 0, .085, .28, .08);
        figure.position.set(x, .35, z);
        group.add(figure);
        return { pos, figure };
      });

      particles = [];
      for (let i = 0; i < 29; i++) {
        const x = (random(i * 7) - .5) * level.width;
        const z = (random(i * 7 + 1) - .5) * level.height;
        const phase = random(i * 7 + 2) * Math.PI * 2;
        const y = .25 + random(i * 7 + 3) * 1.25;
        const mote = aura(group, glowTexture, theme.bloom, x, y, z, .16 + random(i * 7 + 4) * .15);
        particles.push({ mote, x, y, z, phase });
      }
    }

    function groundRing(color, inner, outer) {
      const ring = new T.Mesh(new T.RingGeometry(inner, outer, 48), basic(color, { transparent: true, side: T.DoubleSide }));
      ring.userData.temporaryGeometry = true;
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);
      return ring;
    }

    function rebuild(nextLevel) {
      if (group) {
        group.traverse((node) => {
          if (node.userData.temporaryGeometry) node.geometry.dispose();
          if (node.isInstancedMesh) node.dispose();
        });
        materials.forEach((material) => material.dispose());
        world.remove(group);
      }
      level = nextLevel;
      group = new T.Group();
      materials = [];
      world.add(group);
      const theme = themes[level.palette];
      sky.color.set(theme.sky);
      buildTerrain(theme);
      buildProps(theme);
      rabbit = creature(true);
      foxes = level.patrols.map(() => creature(false));
      const alertColor = basic(0xffcd80);
      alerts = foxes.map(() => {
        const sign = new T.Group();
        mesh(sign, "box", alertColor, 0, .075, 0, .055, .16, .03).castShadow = false;
        mesh(sign, "box", alertColor, 0, -.059, 0, .055, .052, .03).castShadow = false;
        group.add(sign);
        return sign;
      });
      heading = mesh(group, "cone", basic(0xffe1ac), 0, .07, 0, .086, .19, .086);
      heading.castShadow = heading.receiveShadow = false;
      const amber = basic(0xffd17f, { transparent: true, opacity: .24, depthWrite: false });
      trails = level.patrols.flatMap(() => Array.from({ length: 3 }, () => {
        const square = mesh(group, "box", amber, 0, .039, 0, .925, .013, .925);
        square.castShadow = square.receiveShadow = false;
        return square;
      }));
      sound = groundRing(0xffcc7e, .95, 1);
      soundCenter = groundRing(0xffcf87, .32, .37);
      hover = groundRing(0xc2ffdc, .34, .37);
      hovering = -1;
      resized = true;
    }

    function resize() {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.position.set(2.2, 11, 8.1);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const inverse = camera.matrixWorldInverse;
      let maxX = 0, maxY = 0, minY = Infinity;
      const corner = new T.Vector3();
      for (const x of [-level.width / 2, level.width / 2]) {
        for (const z of [-level.height / 2, level.height / 2]) {
          for (const y of [-.8, z < 0 ? 2 : .8]) {
            corner.set(x, y, z).applyMatrix4(inverse);
            maxX = Math.max(maxX, Math.abs(corner.x));
            maxY = Math.max(maxY, corner.y);
            minY = Math.min(minY, corner.y);
          }
        }
      }
      const aspect = width / height;
      const halfHeight = Math.max((maxY - minY) / 2 + .19, (maxX + .25) / aspect);
      const center = (maxY + minY) / 2;
      camera.left = -halfHeight * aspect;
      camera.right = halfHeight * aspect;
      camera.top = center + halfHeight;
      camera.bottom = center - halfHeight;
      camera.updateProjectionMatrix();
      resized = false;
    }

    function update(nextLevel, next, now) {
      const changed = nextLevel !== level;
      if (changed) rebuild(nextLevel);
      before = changed || !state || next.turn < state.turn ? next : state;
      state = next;
      when = now;
      dirty = true;

      trails.forEach((marker, i) => {
        const fox = state.foxes[Math.floor(i / 3)];
        let pos = fox.pos;
        for (let step = 0; step <= i % 3 && pos !== -1; step++) pos = level.step(pos, fox.facing);
        marker.visible = pos !== -1 && level.cells[pos] !== "g";
        if (marker.visible) {
          const [x, z] = place(pos);
          marker.position.set(x, .045 + Math.floor(i / 3) * .003, z);
        }
      });
      carrots.forEach(({ pos, g, glow }) => { g.visible = glow.visible = state.carrots.includes(pos); });
      refills.forEach(({ pos, figure }) => { figure.visible = state.refills.includes(pos); });
    }

    function move(figure, oldPos, pos, facing, progress, jump) {
      const [x, z] = place(pos);
      const [ox, oz] = place(oldPos);
      const sliding = Math.abs(x - ox) + Math.abs(z - oz) === 1;
      const amount = sliding ? 1 - (1 - progress) ** 2 : 1;
      const height = sliding ? Math.sin(Math.PI * progress) * jump : 0;
      figure.position.set(ox + (x - ox) * amount, .026 + height, oz + (z - oz) * amount);
      figure.rotation.y = rot[facing];
    }

    function paint(now) {
      const animated = !reduced.matches;
      const seconds = animated ? now / 1000 : 0;
      waterClock.value = seconds;
      const progress = animated ? Math.min((now - when) / 185, 1) : 1;
      move(rabbit, before.rabbit, state.rabbit, state.direction, progress, .24);
      const [dx, dz] = Burrow.moves[state.direction];
      heading.position.set(rabbit.position.x + dx * .36, .083, rabbit.position.z + dz * .36);
      heading.rotation.set(Math.PI / 2, 0, 0);
      heading.rotateZ(-rot[state.direction]);
      foxes.forEach((fox, i) => {
        move(fox, before.foxes[i].pos, state.foxes[i].pos, state.foxes[i].facing, progress, .08);
        const sign = alerts[i];
        sign.visible = state.foxes[i].target !== null;
        sign.position.set(fox.position.x, fox.position.y + .97, fox.position.z);
        sign.quaternion.copy(camera.quaternion);
      });
      carrots.forEach(({ pos, g, glow }) => {
        g.position.y = .19 + Math.sin(seconds * 2.7 + pos) * .063;
        g.rotation.y = seconds * .8 + pos;
        glow.quaternion.copy(camera.quaternion);
      });
      refills.forEach(({ pos, figure }) => { figure.rotation.y = seconds * .7 + pos; });
      water.forEach(({ wave, x, phase }) => { wave.position.x = x + Math.sin(seconds * 1.4 + phase) * .23; });
      particles.forEach(({ mote, x, y, z, phase }) => {
        mote.position.set(x + Math.cos(seconds * .65 + phase) * .21, y + Math.sin(seconds + phase) * .17, z + Math.sin(seconds * .58 + phase) * .24);
        mote.material.opacity = (1 + Math.sin(seconds * 1.7 + phase)) * .45;
        mote.quaternion.copy(camera.quaternion);
      });
      sound.visible = soundCenter.visible = Boolean(state.noise);
      if (state.noise) {
        const [x, z] = place(state.noise.pos);
        const pulse = animated ? ((now - when) % 1400) / 1400 : .21;
        sound.position.set(x, .075, z);
        sound.scale.setScalar(.3 + pulse * Math.min(2.4, state.noise.radius * .35));
        sound.material.color.set(state.noise.decoy ? 0xa5ffea : 0xffc686);
        sound.material.opacity = .64 * (1 - pulse);
        soundCenter.position.set(x, .065, z);
        soundCenter.material.color.copy(sound.material.color);
      }
      hover.visible = hovering >= 0;
      if (hover.visible) {
        const [x, z] = place(hovering);
        hover.position.set(x, .07, z);
      }
      renderer.shadowMap.needsUpdate = dirty || animated && now - when < 235;
      renderer.render(world, camera);
    }

    function frame(now) {
      if (active && state && (dirty || resized || !reduced.matches)) {
        if (resized) resize();
        paint(now);
        dirty = false;
      }
      requestAnimationFrame(frame);
    }

    function cellAt(event) {
      const bounds = canvas.getBoundingClientRect();
      mouse.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
      picking.setFromCamera(mouse, camera);
      if (!picking.ray.intersectPlane(floor, hit)) return -1;
      const x = Math.floor(hit.x + level.width / 2);
      const z = Math.floor(hit.z + level.height / 2);
      if (x < 0 || x >= level.width || z < 0 || z >= level.height) return -1;
      return z * level.width + x;
    }

    canvas.addEventListener("pointermove", (event) => {
      const pos = cellAt(event);
      const adjacent = Object.keys(Burrow.moves).some((direction) => level.step(state.rabbit, direction) === pos);
      hovering = adjacent ? pos : -1;
      dirty = true;
    });
    canvas.addEventListener("pointerleave", () => { hovering = -1; dirty = true; });
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      contextChanged(false);
    });
    canvas.addEventListener("webglcontextrestored", () => {
      dirty = true;
      contextChanged(true);
    });
    requestAnimationFrame(frame);
    return {
      update, cellAt,
      setActive(value) {
        active = value;
        resized = true;
      },
    };
  }

  return { scene };
})();
