// Plumes nacrées en 3D : des ailes, puis un halo, puis une jauge.
// WebGL si le navigateur l'autorise, canvas 2D sinon (LibreWolf le coupe). Aucune bibliothèque.
{
const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
const borne = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mel = (a, b, t) => a + (b - a) * t;
const doux = (x) => { x = borne(x); return x * x * x * (x * (6 * x - 15) + 10); };

/* ---------- Cartes inclinables ---------- */
const cartes = [...document.querySelectorAll(".spotlight, .route, .now")];
cartes.forEach((c) => {
  c.classList.add("tilt");
  // L'inclinaison prend le relais une fois l'entrée terminée
  new MutationObserver((_, o) => {
    if (c.classList.contains("is-visible")) { o.disconnect(); setTimeout(() => c.classList.add("pose"), 1300); }
  }).observe(c, { attributes: true, attributeFilter: ["class"] });
  if (calme) return;
  c.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = c.getBoundingClientRect(), x = borne((e.clientX - r.left) / r.width), y = borne((e.clientY - r.top) / r.height);
    const f = Math.min(1, 380 / r.width); // une grande carte s'incline moins
    c.style.setProperty("--ry", (x - .5) * 16 * f + "deg");
    c.style.setProperty("--rx", (.5 - y) * 13 * Math.max(f, .5) + "deg");
    c.style.setProperty("--mx", x * 100 + "%");
    c.style.setProperty("--my", y * 100 + "%");
  });
  c.addEventListener("pointerleave", () => { c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); });
});
document.querySelectorAll(".route").forEach((r, i) => r.style.setProperty("--retard", (i % 3) * .09 + "s"));

/* ---------- Scène ---------- */
const cv = document.createElement("canvas");
cv.id = "plumes"; cv.setAttribute("aria-hidden", "true");
document.querySelector(".aura").after(cv);
const N = 180, FOCALE = 1500;
const gl = cv.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
const c2 = gl ? null : cv.getContext("2d");
let W = 1, H = 1, peint;
// Sans WebGL, redessiner les halos flous animés derrière les plumes coûte la moitié des images
if (c2) document.documentElement.classList.add("sans-webgl");

// Dégradé du titre : mauve, rose, doré ; [ombre, lumière]
const TEINTES = [[[.60, .50, .94], [.90, .86, 1]], [[.86, .62, .86], [1, .92, .98]], [[.90, .74, .44], [1, .97, .88]]];

if (gl) {
  const v3 = (c) => `vec3(${c.map((x) => x.toFixed(3)).join()})`;
  const VS = `#version 300 es
  layout(location=0) in vec2 a; layout(location=1) in vec3 iP; layout(location=2) in vec4 iQ; layout(location=3) in vec4 iS;
  uniform vec2 V; uniform float F; out vec3 n; out vec2 q; out float teinte, voile;
  vec3 tourne(vec4 r, vec3 v){ return v + 2.*cross(r.xyz, cross(r.xyz, v) + r.w*v); }
  void main(){
    float v = a.y, L = iS.x, l = iS.y; teinte = iS.z; voile = iS.w; q = a;
    float w = pow(max(sin(3.14159*pow(v, .58)), 0.), .75)*(1. - .25*v);
    vec3 p = tourne(iQ, vec3(a.x*l*w + .11*L*v*v, v*L, L*.16*v*v - l*.35*a.x*a.x)) + iP;
    n = tourne(iQ, normalize(vec3(.75*a.x, -.32*v, 1.)));
    float k = max(1. - p.z/F, .15);
    gl_Position = vec4(p.xy*2./V, 0., k);
  }`;
  const FS = `#version 300 es
  precision highp float; in vec3 n; in vec2 q; in float teinte, voile; out vec4 o;
  void main(){
    vec3 N = normalize(n); if (N.z < 0.) N = -N;
    vec3 L = normalize(vec3(.45, .65, .6));
    float d = smoothstep(.36, .97, dot(N, L)*.5 + .5), t = clamp(teinte, 0., 1.)*2.;
    vec3 om = t < 1. ? mix(${v3(TEINTES[0][0])}, ${v3(TEINTES[1][0])}, t) : mix(${v3(TEINTES[1][0])}, ${v3(TEINTES[2][0])}, t - 1.);
    vec3 cl = t < 1. ? mix(${v3(TEINTES[0][1])}, ${v3(TEINTES[1][1])}, t) : mix(${v3(TEINTES[1][1])}, ${v3(TEINTES[2][1])}, t - 1.);
    vec3 c = mix(om, cl, d);
    c = mix(c, vec3(1.), .6*pow(max(dot(reflect(-L, N), vec3(0,0,1)), 0.), 10.));
    float e = 1. - abs(q.x), f = fwidth(q.x);
    c = mix(c, vec3(1.), .85*(1. - smoothstep(f*.6, f*2.2, e)));                       // bord de lumière
    c = mix(c, vec3(1.), .6*(1. - smoothstep(f*.4, f*1.2, abs(q.x)))*step(q.y, .92));  // nervure
    float al = voile*mix(.62, .9, 1. - d)*smoothstep(0., .22, q.y + .06);
    o = vec4(c*al, al);
  }`;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  const uV = gl.getUniformLocation(pr, "V"), uF = gl.getUniformLocation(pr, "F"), C = 8, R = 18, pts = [], idx = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) pts.push(i / C * 2 - 1, j / R);
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { const k = j * (C + 1) + i; idx.push(k, k + 1, k + C + 1, k + 1, k + C + 2, k + C + 1); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  const D = new Float32Array(N * 11);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, D.byteLength, gl.DYNAMIC_DRAW);
  [[1, 3, 0], [2, 4, 12], [3, 4, 28]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 44, o); gl.vertexAttribDivisor(l, 1); });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  peint = (os) => {
    os.forEach((o, i) => { D.set(o.p, i * 11); D.set(o.q, i * 11 + 3); D.set(o.s, i * 11 + 7); });
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D); gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uV, W, H); gl.uniform1f(uF, FOCALE);
    gl.drawElementsInstanced(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0, N);
  };
  cv.addEventListener("webglcontextlost", () => { cv.style.display = "none"; });
} else if (c2) {
  const K = 9, VV = Array.from({ length: K }, (_, j) => j / (K - 1));
  const larg = VV.map((v) => Math.pow(Math.max(Math.sin(Math.PI * Math.pow(v, .58)), 0), .75) * (1 - .25 * v));
  const couleur = (R, x, v, teinte, voile) => {
    const a = .75 * x, b = -.32 * v, l = Math.hypot(a, b, 1);
    let n = [0, 3, 6].map((i) => (R[i] * a + R[i + 1] * b + R[i + 2]) / l); if (n[2] < 0) n = n.map((u) => -u);
    let d = borne(((n[0] * .453 + n[1] * .655 + n[2] * .604) * .5 + .5 - .36) / .61); d = d * d * (3 - 2 * d);
    const t = borne(teinte) * 2, i = t < 1 ? 0 : 1, f = t - i;
    const c = [0, 1, 2].map((k) => 255 * mel(mel(TEINTES[i][0][k], TEINTES[i + 1][0][k], f), mel(TEINTES[i][1][k], TEINTES[i + 1][1][k], f), d) | 0);
    return `rgba(${c},${(voile * mel(.9, .62, d) * (v < .1 ? .35 : 1)).toFixed(3)})`;
  };
  peint = (os) => {
    const e = cv.width / W;
    c2.setTransform(1, 0, 0, 1, 0, 0); c2.clearRect(0, 0, cv.width, cv.height); c2.setTransform(e, 0, 0, e, W / 2 * e, H / 2 * e);
    c2.lineJoin = "round";
    const trace = (q) => { c2.beginPath(); q.forEach((v, i) => i ? c2.lineTo(v[0], v[1]) : c2.moveTo(v[0], v[1])); };
    for (const o of os) {
      const [x, y, z, w] = o.q, [L, l, teinte, voile] = o.s;
      const R = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
      const bord = (a) => VV.map((v, j) => {
        const lx = a * l * larg[j] + .11 * L * v * v, ly = v * L, lz = L * .16 * v * v - l * .35 * a * a;
        const k = Math.max(1 - (o.p[2] + R[6] * lx + R[7] * ly + R[8] * lz) / FOCALE, .15);
        return [(o.p[0] + R[0] * lx + R[1] * ly + R[2] * lz) / k, -(o.p[1] + R[3] * lx + R[4] * ly + R[5] * lz) / k];
      });
      const a = bord(0);
      if (a.every((q) => Math.abs(q[0]) > W / 2 + 40) || a.every((q) => Math.abs(q[1]) > H / 2 + 40)) continue;
      const T = bord(-1).concat(bord(1).reverse()), b = a[0], h = a[K - 1], G = c2.createLinearGradient(b[0], b[1], h[0], h[1]);
      G.addColorStop(0, couleur(R, .1, 0, teinte, voile)); G.addColorStop(.3, couleur(R, .1, .3, teinte, voile)); G.addColorStop(1, couleur(R, .1, 1, teinte, voile));
      trace(T); c2.closePath(); c2.fillStyle = G; c2.fill();
      c2.strokeStyle = `rgba(255,255,255,${.8 * voile})`; c2.lineWidth = 1; c2.stroke();
      trace(a.slice(0, -1)); c2.lineWidth = .7; c2.stroke();
    }
  };
}

if (peint) {
/* Quaternions [x, y, z, w] */
const qx = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)], qy = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)], qz = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const rot = (q, v) => { const c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], t = c(q, v).map((x, i) => x + q[3] * v[i]), u = c(q, t); return v.map((x, i) => x + 2 * u[i]); };
const hasard = Array.from({ length: N }, (_, i) => { const x = Math.sin(i * 91.7 + 3.1) * 43758.5; return x - Math.floor(x); });

let souris = [0, 0], vise = [0, 0], temps = 0;
const cadre = (el) => { const r = el.getBoundingClientRect(); return { g: r.left - W / 2, d: r.right - W / 2, h: H / 2 - r.top, b: H / 2 - r.bottom, x: r.left + r.width / 2 - W / 2, y: H / 2 - r.top - r.height / 2 }; };
const elMain = document.querySelector("main"), elTitre = document.querySelector(".hero__title"), elTete = document.querySelector("#guide .section__head"), elNow = document.querySelector(".now");

/* 1. Ailes : 4 rangs de plumes par côté le long d'un bras en S */
const plan = [];
for (const s of [-1, 1]) for (const [n, l, w, z] of [[30, 1, .1, 0], [26, .64, .092, 10], [20, .38, .074, 20], [14, .2, .056, 30]]) for (let k = 0; k < n; k++) {
  const t = k / (n - 1), u = 1 - t, P = [[.13, -.42], [.2, .12], [.42, .3], [.98, .34]], b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  plan.push({ s, t, z, th: (-98 + 150 * Math.pow(t, 1.25)) * Math.PI / 180,
    x: b.reduce((a, c, i) => a + c * P[i][0], 0), y: b.reduce((a, c, i) => a + c * P[i][1], 0),
    l: l * (.56 + .5 * Math.pow(t, 1.3) + .12 * Math.sin(t * 9)), w: w * (1 + .25 * t) });
}
const ailes = () => {
  const c = cadre(elTitre), m = cadre(elMain), large = W > 960, E = large ? Math.min(W * .172, H * .29, 310) : Math.min(W * .3, 210), sort = borne(scrollY / H);
  const X = large ? m.d - E * .3 : W * .16, Y = c.y - (large ? E * .34 : 0), g = mul(qy(-.16 + souris[0] * .3 + sort * .8), qx(.06 + souris[1] * .2 - sort * .3)), bat = Math.sin(temps * 1.05) * .1;
  return (i) => {
    const p = plan[i], q = mul(g, qy(p.s * (-.42 + bat * (.5 + p.t) + sort * .5)));
    const v = rot(q, [p.s * p.x * E, p.y * E, p.z * E / 420]);
    return { p: [X + v[0], Y + v[1], v[2]], q: mul(mul(q, qz(Math.atan2(-p.s * Math.cos(p.th), Math.sin(p.th)) + Math.sin(temps * 1.05 - p.t * 2.2) * .03 * p.s)), qy(p.s * .2)),
      s: [p.l * E * .95, p.w * E, p.t * .55 + (1 - p.z / 30) * .42 * p.t, large ? .8 : .5], c: p.z * 4 + p.t };
  };
};
/* 2. Halo : couronne inclinée qui tourne, à droite du titre « Allez droit au but » */
const halo = () => {
  const c = cadre(elTete), m = cadre(elMain), large = W > 760, R = large ? Math.min(W * .125, 185) : W * .3;
  const X = large ? m.d - R * 1.25 : W * .16, Y = c.y + (large ? 6 : 0), tour = temps * .16 + scrollY / H * 1.6, g = mul(qz(-.16 + souris[0] * .08), qx(-1.16 + souris[1] * .18));
  return (i) => {
    const k = i % 60, rg = i / 60 | 0, a = (k + rg / 3) / 60 * Math.PI * 2 + tour, r = R * [1, .93, 1.05][rg], v = rot(g, [Math.cos(a) * r, Math.sin(a) * r, (rg - 1) * R * .07]);
    return { p: [X + v[0], Y + v[1], v[2]], q: mul(mul(g, qz(a - .32 + rg * .2)), mul(qy(.7), qx(.2))), s: [R * [.5, .4, .34][rg], R * .062, .62 + .38 * Math.sin(a + 1), large ? .85 : .55], c: v[2] };
  };
};
/* 3. Jauge : 60 colonnes de plumes à droite de « En ce moment », 27 colorées = 45 % */
const jauge = () => {
  const n = cadre(elNow), m = cadre(elMain), cote = m.d - n.d > 260, g0 = cote ? n.d + 56 : n.g + 20, g1 = cote ? m.d - 46 : n.d - 20, bas = cote ? n.b + 4 : n.h - 26, h = cote ? Math.min(150, n.h - n.b) : 90;
  return (i) => {
    const k = i % 60, rg = i / 60 | 0, t = k / 59, plein = k < 27, o = Math.sin(temps * 1.2 - k * .22 + rg) * .5 + .5;
    return { p: [mel(g0, g1, t), bas + rg * 3, rg * 26 - 30], q: mul(mul(qz(-.2 - .12 * o + (rg - 1) * .16 + souris[0] * -.1), qx(-.1 - .22 * o)), qy(-.5 + rg * .3)),
      s: [h * [.92, .72, .5][rg] * (.84 + .16 * Math.sin(k * .5 + rg)), h * .075, plein ? k / 26 : .1, plein ? .92 : .26], c: rg * 100 + k };
  };
};
const formes = [ailes, halo, jauge];

/* Chaque forme tient sur une plage de défilement ; les plumes volent entre deux plages */
let plages = [];
const mesure = () => {
  W = cv.clientWidth; H = cv.clientHeight;
  const dpr = Math.min(devicePixelRatio || 1, gl ? 2 : 1.25);
  cv.width = W * dpr; cv.height = H * dpr;
  const y = (el) => { const r = el.getBoundingClientRect(); return r.top + scrollY + r.height / 2 - H / 2; }, max = document.documentElement.scrollHeight - H;
  const fin = Math.max(Math.min(y(elNow), max) - H * .05, max * .85), h1 = borne(y(elTete) - H * .02, max * .3, max * .68), h0 = Math.max(h1 - H * .2, max * .25);
  plages = max < 60 ? [[0, 1e9], [2e9, 2e9], [3e9, 3e9]] : [[-1e9, Math.min(H * .04, max * .06)], [h0, h1], [fin, 1e9]];
  reveil();
};
const etape = (y) => { for (let i = 0; i < 2; i++) { const a = plages[i][1], b = plages[i + 1][0]; if (y <= a) return i; if (y < b) return i + (y - a) / (b - a); } return 2; };

const etoile = document.querySelector(".nav__star");
let e = 0, boucle = 0, avant = 0;
const dessine = (ms) => {
  boucle = 0;
  const dt = Math.min((ms - avant) / 1000, .05); avant = ms; if (!calme) temps += dt;
  const but = calme ? 0 : etape(scrollY), k = 1 - Math.exp(-dt * 8);
  e += (but - e) * k; if (Math.abs(but - e) < .0005) e = but;
  souris = souris.map((v, i) => v + (vise[i] - v) * k * .5);
  const i0 = Math.min(e | 0, 1), T = e - i0, A = T < 1 ? formes[i0]() : null, B = T > 0 ? formes[i0 + 1]() : null, os = [];
  for (let i = 0; i < N; i++) {
    const t = doux(T * 1.5 - hasard[i] * .5);
    if (t <= 0) { os.push(A(i)); continue; }
    if (t >= 1) { os.push(B(i)); continue; }
    const a = A(i), b = B(i), s = a.q.reduce((x, v, j) => x + v * b.q[j], 0) < 0 ? -1 : 1, arc = Math.sin(Math.PI * t), h = hasard[(i * 7) % N] - .5;
    const p = a.p.map((v, j) => mel(v, b.p[j], t));
    p[0] += arc * h * W * .5; p[1] += arc * (hasard[(i * 13) % N] - .5) * H * .4; p[2] += arc * (hasard[i] * 420 - 80);
    const q = a.q.map((v, j) => v * (1 - t) + b.q[j] * s * t), l = Math.hypot(...q);
    os.push({ p, q: mul(q.map((v) => v / l), mul(qy(arc * h * 4), qx(arc * h * 2.4))), s: a.s.map((v, j) => mel(v, b.s[j], t)), c: mel(a.c, b.c, t) + arc * hasard[i] * 300 });
  }
  peint(os.sort((x, y) => x.c - y.c));
  if (!calme) reveil();
};
const reveil = () => { if (!boucle && !document.hidden) boucle = requestAnimationFrame(dessine); };
document.addEventListener("visibilitychange", reveil);
if (!calme) {
  addEventListener("scroll", () => etoile.style.setProperty("--tour", scrollY * .6 + "deg"), { passive: true });
  addEventListener("pointermove", (ev) => { if (ev.pointerType === "mouse") vise = [ev.clientX / W * 2 - 1, ev.clientY / H * 2 - 1]; }, { passive: true });
}
const taille = new ResizeObserver(mesure); taille.observe(document.body); taille.observe(cv);
mesure();
}
}
