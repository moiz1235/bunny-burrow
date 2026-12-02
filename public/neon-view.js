"use strict";

const NeonView = (() => {
  const { preview } = NeonRules;
  const colors = [0x7fffe5, 0xffc36e];

  function fallback(canvas, level) {
    const { width, height, cells } = level;
    const ctx = canvas.getContext("2d");
    const tile = 34;
    canvas.width = width * tile;
    canvas.height = height * tile;
    function update(state, seat, hintTile) {
      const seen = new Set(preview(state));
      [...cells].forEach((kind, i) => {
        const x = i % width * tile;
        const y = Math.floor(i / width) * tile;
        ctx.fillStyle = ({ "#": "#17243d", g: "#276456", A: "#325293", B: "#325293", p: "#72478d", D: state.gate ? "#357867" : "#72478d" })[kind] || "#303d53";
        ctx.fillRect(x, y, tile - 1, tile - 1);
        if (seen.has(i)) {
          ctx.fillStyle = "#ff8a4aab";
          ctx.fillRect(x + 1, y + 1, tile - 3, tile - 3);
        }
        const carrotCount = state.remaining.filter((pos) => pos === i).length;
        const icon = state.drones.some((d) => d.pos === i) ? "🦊" : carrotCount ? "🥕" : kind === "p" ? "◇" : kind === "D" ? (state.gate ? "↔" : "▣") : "";
        ctx.font = "18px system-ui";
        ctx.textAlign = "center";
        ctx.fillStyle = "#f0e5ff";
        ctx.fillText(icon, x + 16, y + 23);
        if (carrotCount > 1) {
          ctx.font = "bold 10px system-ui";
          ctx.fillText(String(carrotCount), x + 27, y + 13);
        }
      });
      if (hintTile !== null) {
        ctx.strokeStyle = "#fff29b";
        ctx.lineWidth = 2;
        ctx.strokeRect(hintTile % width * tile + 3, Math.floor(hintTile / width) * tile + 3, tile - 7, tile - 7);
      }
      state.rabbits.forEach((pos, i) => {
        if (pos === null) return;
        const shared = state.rabbits.length === 2 && state.rabbits[0] === state.rabbits[1];
        const x = pos % width * tile + 17 + (shared ? (i - .5) * 10 : 0);
        const y = Math.floor(pos / width) * tile + 17;
        ctx.fillStyle = "#" + colors[state.soloSeat ?? i].toString(16);
        ctx.beginPath();
        ctx.arc(x, y, seat === i ? 8 : 6, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    function cellAt(event) {
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((event.clientX - rect.left) / rect.width * width);
      const y = Math.floor((event.clientY - rect.top) / rect.height * height);
      return x >= 0 && x < width && y >= 0 && y < height ? y * width + x : -1;
    }
    return { update, cellAt };
  }

  function three(canvas, level, onLost) {
    const { width, height, cells, plate, door, carrots } = level;
    const spot = (cell) => [cell % width - (width - 1) / 2, Math.floor(cell / width) - (height - 1) / 2];
    const T = THREE;
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;

    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-7, 7, 5, -5, .1, 60);
    const key = new T.DirectionalLight(width > 13 ? 0xbbdbff : 0xc9dbff, 2.8);
    key.position.set(-4, 10, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: .1, far: 27 });
    key.shadow.normalBias = .022;
    const rim = new T.DirectionalLight(0x61ffdc, 1.55);
    rim.position.set(4, 4, -7);
    scene.add(key, rim, new T.HemisphereLight(0xb5c5fb, 0x3c3765, 1.45));
    const box = new T.BoxGeometry(1, 1, 1);
    const sphere = new T.SphereGeometry(1, 16, 12);
    const leaf = new T.IcosahedronGeometry(1, 1);
    const cone = new T.ConeGeometry(1, 1, 10);
    const standard = (color, rest = {}) => new T.MeshStandardMaterial({ color, roughness: .64, ...rest });
    const lit = (color, power = .62) => standard(color, { emissive: color, emissiveIntensity: power, roughness: .43 });
    const glow = (color, opacity = 1) => new T.MeshBasicMaterial({ color, opacity, toneMapped: false, transparent: opacity < 1, depthWrite: opacity === 1 });
    const deck = standard(0x1b2b50, { metalness: .55 });
    const armor = standard(0x374b73, { metalness: .59 });
    const dark = standard(0x101827, { metalness: .5 });
    const silver = standard(0xcadfdc, { roughness: .38 });
    const orange = lit(0xda6b37, .17);
    const mint = lit(0x5efad1, .82);
    const violet = lit(0xcb84ff, .68);
    const gold = lit(0xffb16d, .8);
    const blue = lit(0x6eb5ff, .75);
    const homeBlue = glow(0x428de5);
    const habitat = standard(0x367f61);
    const foliage = lit(0x379a69, .16);
    const brightLeaf = lit(0x6cc28a, .23);
    const glass = new T.MeshBasicMaterial({ color: 0x60bddd, transparent: true, opacity: .06, depthWrite: false });
    const guidance = [lit(colors[0], .67), lit(colors[1], .67)];
    const ringGeometry = new T.RingGeometry(.36, .39, 36);
    const rand = (n) => (Math.sin(n * 67.19 + .21) * 43758.5453 + 43759) % 1;
    const part = (parent, geo, mat, x,y,z,sx,sy,sz, shadow = true) => {
      const mesh = new T.Mesh(geo, mat);
      mesh.position.set(x,y,z);
      mesh.scale.set(sx,sy,sz);
      mesh.castShadow = shadow;
      mesh.receiveShadow = shadow;
      parent.add(mesh);
      return mesh;
    };
    const cube = (mat, x,y,z,sx,sy,sz, shadow = true) => part(scene, box, mat, x,y,z,sx,sy,sz,shadow);
    const ring = (parent, mat, x,y,z) => {
      const piece = part(parent, ringGeometry, mat, x,y,z,1,1,1,false);
      piece.rotation.x = -Math.PI / 2;
      return piece;
    };

    const halfW = width / 2;
    const halfD = height / 2;
    cube(deck, 0,-.27,0,width + .4,.55,height + .38);
    cube(dark, 0,-.62,0,width - .25,.16,height - .1);
    for (const edge of [-1, 1]) {
      cube(blue, 0,-.17,edge * (halfD + .198),width + .38,.034,.014,false);
      cube(blue, edge * (halfW + .204),-.17,0,.014,.034,height + .38,false);
      cube(armor, edge * (halfW + .05),.11,0,.15,.25,height + .16);
      cube(armor, 0,.11,edge * (halfD + .04),width + .25,.25,.13);
    }
    for (const offset of [-1, -.5, 0, .5, 1]) {
      const x = (halfW + .05) * offset;
      cube(armor,x,1.02,-halfD-.05,.11,2.1,.15);
      cube(mint,x,1.52,-halfD+.06,.026,.73,.023,false);
    }
    cube(armor,0,2.08,-halfD-.05,width + .21,.12,.15);
    cube(mint,0,2,-halfD+.05,width + .05,.036,.024,false);
    cube(glass,0,1.09,-halfD-.04,width,1.89,.02,false);
    for (const x of [-halfW-.05, halfW+.05]) {
      cube(armor,x,1.07,-halfD+2.26,.11,2.01,.13);
      cube(armor,x,1.66,-halfD+1.08,.11,.1,2.3).rotation.x = .35;
      cube(glass,x,.93,-halfD+1.08,.018,1.62,2.15,false);
    }

    const slabs = ["#283e5c", "#314561", "#293c55", "#344b66"].map((color) => standard(color, { metalness: .22 }));
    let plateFace;
    [...cells].forEach((kind, pos) => {
      const [x,z] = spot(pos);
      cube(kind === "g" ? habitat : slabs[pos % slabs.length],x,.018,z,.973,.07,.973);
      if (kind === "#") {
        cube(armor,x,.22,z,.91,.37,.91);
        cube(deck,x,.414,z,.76,.075,.76);
        cube(pos % 3 === 0 ? mint : blue,x,.39,z+.459,.41,.03,.017,false);
      }
      if (kind === "g") {
        cube(armor,x,.105,z,.87,.16,.86);
        cube(dark,x,.198,z,.77,.05,.76);
        cube(mint,x,.14,z+.437,.52,.023,.019,false);
        for (let i = 0; i < 11; i++) {
          const dx = (rand(pos * 19 + i) - .5) * .64;
          const dz = (rand(pos * 31 + i) - .5) * .66;
          const sy = .12 + rand(pos + i * 37) * .25;
          const blade = part(scene,leaf,i % 3 ? foliage : brightLeaf,x+dx,.19+sy*.64,z+dz,.068,sy,.085);
          blade.rotation.set((i % 3 - 1) * .45, i * .43, (i % 5 - 2) * .24);
        }
      }
      if ("AB".includes(kind)) {
        cube(homeBlue,x,.065,z,.9,.05,.87,false);
        cube(glow(0x1b4d8b),x,.095,z,.77,.03,.74,false);
        ring(scene,blue,x,.118,z);
      }
      if (pos === plate) {
        cube(dark,x,.1,z,.83,.15,.83);
        plateFace = cube(violet,x,.188,z,.69,.035,.69,false);
        cube(dark,x,.21,z,.48,.03,.48).rotation.y = Math.PI / 4;
        ring(scene,violet,x,.233,z);
      }
    });
    const [gx,gz] = spot(door);
    const [px,pz] = spot(plate);
    cube(violet,(gx+px)/2,.07,gz-.34,Math.abs(gx-px),.013,.038,false);
    cube(violet,px,.07,(gz+pz)/2-.17,.038,.013,Math.abs(gz-pz)+.34,false);
    for (const shift of [-1, 1]) {
      cube(armor,gx,.57,gz+shift*.45,.24,1.04,.14);
      cube(violet,gx+.13,.62,gz+shift*.45,.019,.74,.053,false);
    }
    cube(armor,gx,1.1,gz,.26,.13,1.01);
    const gate = new T.Group();
    gate.position.set(gx,.06,gz);
    scene.add(gate);
    part(gate,box,armor,0,.47,0,.18,.84,.73);
    for (const offset of [-.21,0,.21]) part(gate,box,violet,.095,.47,offset,.026,.62,.035,false);
    const gateMarker = ring(scene,violet,gx,.069,gz);

    function actor(drone, i) {
      const unit = new T.Group();
      const m = (shape, mat, ...v) => part(unit,shape,mat,...v);
      if (drone) {
        m(sphere,orange,0,.23,-.06,.22,.19,.33);
        m(sphere,orange,0,.34,.2,.204,.175,.19);
        m(sphere,dark,0,.31,.316,.138,.068,.09);
        m(sphere,orange,.04,.21,-.43,.106,.102,.23);
        for (const sign of [-1,1]) {
          m(cone,orange,sign*.136,.53,.18,.098,.24,.085).rotation.z = -sign*.28;
          m(box,gold,sign*.097,.34,.367,.074,.037,.019,false);
          m(sphere,armor,sign*.231,.215,-.08,.103,.11,.145);
        }
      } else {
        m(sphere,silver,0,.25,-.086,.226,.234,.277);
        m(sphere,silver,0,.418,.14,.208,.189,.18);
        m(sphere,silver,0,.224,-.335,.105,.094,.103);
        m(sphere,armor,0,.23,-.225,.211,.179,.123);
        m(sphere,guidance[i],0,.362,-.22,.151,.055,.102);
        m(sphere,dark,0,.383,.306,.034,.028,.021);
        for (const sign of [-1,1]) {
          m(sphere,silver,sign*.127,.655,.107,.065,.204,.058).rotation.z = -sign*.25;
          m(sphere,guidance[i],sign*.137,.677,.146,.031,.148,.021).rotation.z = -sign*.25;
          m(sphere,dark,sign*.123,.453,.278,.037,.037,.021);
          m(sphere,armor,sign*.135,.09,.051,.082,.077,.155);
        }
      }
      scene.add(unit);
      return unit;
    }
    const rabbits = [actor(false,0), actor(false,1)];
    const drones = level.dronesAt(0).map(() => actor(true,0));
    const cursor = ring(scene,mint,0,.085,0);
    const hintMarker = ring(scene,glow(0xffe264),0,.104,0);
    hintMarker.scale.setScalar(1.14);
    const seeds = carrots.map((cell) => {
      const [x,z] = spot(cell);
      const carrot = new T.Group();
      carrot.position.set(x,.25,z);
      part(carrot,cone,lit(0xff9b32,.9),0,.07,0,.128,.43,.128).rotation.x = Math.PI;
      for (let i=0;i<3;i++) part(carrot,leaf,brightLeaf,(i-1)*.053,.34,0,.045,.124,.036).rotation.z=(1-i)*.54;
      scene.add(carrot);
      const base = ring(scene,gold,x,.069,z);
      return { carrot, base };
    });
    const scanners = Array.from({length: drones.length * 5}, () => cube(glow(0xff7837,.69),0,.068,0,.91,.014,.91,false));
    for (let i = 0; i < 95; i++) {
      const sx = (rand(i*3)-.5)*32;
      const sz = (rand(i*3+1)-.5)*22;
      if (Math.abs(sx)<halfW+.4 && Math.abs(sz)<halfD+.6) continue;
      const star = .012 + rand(i*3+2)*.036;
      part(scene,sphere,glow(i%4 ? 0x789bd3 : 0x8dffdd),sx,-1.5,sz,star,star,star,false);
    }

    const pointer = new T.Vector2();
    const ray = new T.Raycaster();
    const ground = new T.Plane(new T.Vector3(0,1,0),-.07);
    const hit = new T.Vector3();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let prev, state, trackSeat, changedAt = 0, dirty = true, resize = true, animation;
    let active = true;
    const observer = new ResizeObserver(() => { resize = true; });
    observer.observe(canvas);

    function adjust() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w,h,false);
      camera.position.set(1.9, 12.5, 9.4);
      camera.lookAt(0,.45,0);
      camera.updateMatrixWorld();
      const corners = [-halfW-.35,halfW+.35].flatMap((x) => [
        new T.Vector3(x,2.18,-halfD-.09), new T.Vector3(x,-.65,-halfD-.09), new T.Vector3(x,-.68,halfD+.22),
      ]).map((v) => v.applyMatrix4(camera.matrixWorldInverse));
      const aspect = w/h;
      const ymin = Math.min(...corners.map((p)=>p.y));
      const ymax = Math.max(...corners.map((p)=>p.y));
      const center = (ymin+ymax)/2;
      const span = Math.max((ymax-ymin)/2+.15,(Math.max(...corners.map((p)=>Math.abs(p.x)))+.25)/aspect);
      Object.assign(camera,{ left:-span*aspect,right:span*aspect,bottom:center-span,top:center+span });
      camera.updateProjectionMatrix();
      resize=false;
    }
    const angle = { down:0,right:Math.PI/2,up:Math.PI,left:-Math.PI/2 };
    function update(next, seat, hintTile) {
      if (next !== state) {
        prev = !state || next.turn !== state.turn + 1 || next.soloSeat !== state.soloSeat ? next : state;
        state = next;
        changedAt = performance.now();
      }
      trackSeat = seat;
      hintMarker.visible = hintTile !== null;
      if (hintMarker.visible) {
        const [x,z] = spot(hintTile);
        hintMarker.position.set(x,.104,z);
      }
      dirty = true;
    }
    function draw(now) {
      animation = requestAnimationFrame(draw);
      if (!active || !state || (!dirty && !resize && reduced.matches)) return;
      if (resize) adjust();
      const t = reduced.matches ? 0 : now/1000;
      const p = reduced.matches ? 1 : Math.min(Math.max(0, (now-changedAt)/195),1);
      const moving = p < 1;
      const inSync = state.rabbits[0] === state.rabbits[1];
      rabbits.forEach((rabbit,color)=>{
        const i = state.soloSeat === undefined ? color : state.soloSeat === color ? 0 : -1;
        rabbit.visible = i >= 0 && state.rabbits[i] !== null;
        if (!rabbit.visible) return;
        const [x,z]=spot(state.rabbits[i]), [ox,oz]=spot(prev.rabbits[i] ?? state.rabbits[i]);
        rabbit.position.set(ox+(x-ox)*p+(inSync?(i-.5)*.35:0),.06+(x!==ox||z!==oz?Math.sin(p*Math.PI)*.22:0),oz+(z-oz)*p);
        rabbit.rotation.y=angle[state.facing[i]];
      });
      drones.forEach((drone,i)=>{
        const [x,z]=spot(state.drones[i].pos), [ox,oz]=spot(prev.drones[i].pos);
        drone.position.set(ox+(x-ox)*p,.48+Math.sin(t*4+i)*.064,oz+(z-oz)*p);
        drone.rotation.y=angle[state.drones[i].facing];
      });
      if (trackSeat === null || state.rabbits[trackSeat] === null) cursor.visible = false;
      else {
        cursor.visible = true;
        const color = state.soloSeat ?? trackSeat;
        const unit = rabbits[color];
        cursor.position.set(unit.position.x,.087,unit.position.z);
        cursor.material=guidance[color];
      }
      const scanTiles = preview(state);
      scanners.forEach((mark,i)=>{
        mark.visible=i<scanTiles.length;
        if (mark.visible) {
          const [x,z]=spot(scanTiles[i]);
          mark.position.set(x,.073+i*.001,z);
          mark.material.opacity=.68+Math.sin(t*5+i)*.065;
        }
      });
      gate.position.y = .045 + (Number(prev.gate) * (1 - p) + Number(state.gate) * p) * 1.06;
      gateMarker.material = state.gate ? mint : violet;
      plateFace.material = state.gate ? mint : violet;
      const seenCarrots = new Map();
      seeds.forEach(({carrot,base},index)=>{
        const cell = state.remaining[index];
        carrot.visible = cell !== undefined;
        base.visible = false;
        if (!carrot.visible) return;
        const [x,z] = spot(cell);
        const stack = seenCarrots.get(cell) ?? 0;
        seenCarrots.set(cell, stack + 1);
        carrot.position.set(x + Math.sin(stack * 1.7) * .21,.22 + Math.sin(t*3+cell)*.07 + stack*.055,z + Math.sin(stack * 2.5)*.19);
        if (!stack) {
          base.visible = true;
          base.position.set(x,.069,z);
        }
        carrot.rotation.y=t*.9+cell;
      });
      renderer.shadowMap.needsUpdate=dirty || moving;
      renderer.render(scene,camera);
      dirty=false;
    }
    animation = requestAnimationFrame(draw);

    function cellAt(event) {
      const rect = canvas.getBoundingClientRect();
      pointer.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
      ray.setFromCamera(pointer,camera);
      if (!ray.ray.intersectPlane(ground,hit)) return -1;
      const x = Math.floor(hit.x+width/2), z = Math.floor(hit.z+height/2);
      return x>=0 && x<width && z>=0 && z<height ? z*width+x : -1;
    }
    function contextLost(event) {
      event.preventDefault();
      cancelAnimationFrame(animation);
      observer.disconnect();
      onLost();
    }
    canvas.addEventListener("webglcontextlost", contextLost, { once:true });

    function dispose() {
      cancelAnimationFrame(animation);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", contextLost);
      const geometries = new Set(), materials = new Set();
      scene.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) materials.add(object.material);
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      key.shadow.map?.dispose();
      renderer.dispose();
    }
    return { update, cellAt, dispose, setActive(value) { active = value; resize = true; dirty = true; } };
  }

  return { three, fallback };
})();
