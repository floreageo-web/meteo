"use strict";
/* Meteo: compară două perioade. Fără biblioteci externe; citește doar fișierele din data/. */

const ZI = 864e5;
const PRAG = { ploaie: 2, ninsoare: 0.1 };           // aceleași ca în scripts/normale.py
const LUNI = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
const LUNI3 = ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "nov", "dec"];
const ZILE = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"];
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* ---------- date calendaristice: totul în UTC, ca să nu depindă de fusul browserului ---------- */
const utc = (a, l, z) => new Date(Date.UTC(a, l, z));
const din = s => new Date(s + "T00:00:00Z");
const iso = d => d.toISOString().slice(0, 10);
const plus = (d, n) => new Date(+d + n * ZI);
const nrZile = p => Math.round((p.pana - p.dela) / ZI) + 1;
const zileLuna = (a, l) => utc(a, l + 1, 0).getUTCDate();
const cuAni = (d, n) => {                            // 29 februarie devine 28 în anii obișnuiți
  const a = d.getUTCFullYear() + n, l = d.getUTCMonth();
  return utc(a, l, Math.min(d.getUTCDate(), zileLuna(a, l)));
};
const lunea = d => plus(d, -((d.getUTCDay() + 6) % 7));
const pozAn = d => Math.round((d - utc(d.getUTCFullYear(), 0, 1)) / ZI);
const poz366 = d => Math.round((utc(2000, d.getUTCMonth(), d.getUTCDate()) - utc(2000, 0, 1)) / ZI);
const scurt = d => `${d.getUTCDate()} ${LUNI3[d.getUTCMonth()]}`;
const lung = d => `${d.getUTCDate()} ${LUNI[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

/* ---------- numere în română ---------- */
const nf = z => new Intl.NumberFormat("ro-RO", { minimumFractionDigits: z, maximumFractionDigits: z });
const F = [nf(0), nf(1)];
const rot = (x, z) => { const r = Math.round(x * 10 ** z) / 10 ** z; return r === 0 ? 0 : r; };
const nr = (x, z = 1) => F[z].format(rot(x, z)).replace("-", "−");
const semn = (x, z = 1) => (rot(x, z) > 0 ? "+" : "") + nr(x, z);
const cateZile = n => n === 1 ? "o zi" : (n % 100 >= 20 || (n && n % 100 === 0)) ? `${n} de zile` : `${n} zile`;

/* ---------- starea aplicației ---------- */
const D = { ani: {}, orase: [], normale: null, stare: null };
const S = { oras: "bucuresti", mod: "luna", A: null, B: null, ref: "lung", temp: "max", sort: "nume", sens: 1 };
let minZi, maxZi;

const MASURI = [
  { id: "max", nume: "Maxima zilei, în medie", u: "°", z: 1 },
  { id: "min", nume: "Minima zilei, în medie", u: "°", z: 1 },
  { id: "med", nume: "Temperatura medie", u: "°", z: 1 },
  { id: "ploaie", nume: "Ploaie", u: " mm", z: 1 },
  { id: "zile_ploaie", nume: "Zile cu ploaie", u: "", z: 0, zm: 1 },
  { id: "ninsoare", nume: "Ninsoare", u: " cm", z: 1 },
  { id: "zile_ninsoare", nume: "Zile cu ninsoare", u: "", z: 0, zm: 1 },
];
const TEMP = ["max", "min", "med"];

/* ---------- calcule ---------- */
function serie(oras, p) {
  const out = { zile: [], max: [], min: [], med: [], ploaie: [], ninsoare: [] };
  for (let d = p.dela; d <= p.pana; d = plus(d, 1)) {
    const o = D.ani[d.getUTCFullYear()][oras], i = pozAn(d);
    out.zile.push(d);
    for (const m of ["max", "min", "med", "ploaie", "ninsoare"]) out[m].push(o[m][i]);
  }
  return out;
}
function normala(oras, p, ref = S.ref) {
  const o = D.normale[ref].orase[oras], out = {};
  for (const { id } of MASURI) out[id] = [];
  for (let d = p.dela; d <= p.pana; d = plus(d, 1)) for (const { id } of MASURI) out[id].push(o[id][poz366(d)]);
  return out;
}
const suma = v => v.reduce((a, b) => a + b, 0);
function rezumat(s, eNormala) {
  const r = {};
  for (const m of TEMP) r[m] = suma(s[m]) / s[m].length;
  for (const m of ["ploaie", "ninsoare"]) {
    r[m] = suma(s[m]);
    r["zile_" + m] = eNormala ? suma(s["zile_" + m]) : s[m].filter(x => x >= PRAG[m]).length;
  }
  if (!eNormala) {
    const iM = s.max.indexOf(Math.max(...s.max)), im = s.min.indexOf(Math.min(...s.min));
    r.varf = [s.max[iM], s.zile[iM]];
    r.fund = [s.min[im], s.zile[im]];
  }
  return r;
}

/* ---------- numele perioadelor ---------- */
function eLunaIntreaga(p) {
  return p.dela.getUTCDate() === 1 && +p.pana === +perioadaDin("luna", p.dela).pana;
}
function nume(p) {
  const a = p.dela, b = p.pana;
  if (+a === +b) return lung(a);
  if (S.mod === "luna" && eLunaIntreaga(p)) return `${LUNI[a.getUTCMonth()]} ${a.getUTCFullYear()}`;
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${scurt(a)} ${a.getUTCFullYear()} – ${scurt(b)} ${b.getUTCFullYear()}`;
  if (a.getUTCMonth() === b.getUTCMonth()) return `${a.getUTCDate()}–${b.getUTCDate()} ${LUNI[a.getUTCMonth()]} ${a.getUTCFullYear()}`;
  return `${scurt(a)} – ${scurt(b)} ${b.getUTCFullYear()}`;
}
const acelasiCalendar = () => poz366(S.A.dela) === poz366(S.B.dela) && poz366(S.A.pana) === poz366(S.B.pana);

/* ---------- alegerea perioadelor ---------- */
const taie = p => ({ dela: p.dela < minZi ? minZi : p.dela, pana: p.pana > maxZi ? maxZi : p.pana });
function perioadaDin(mod, d) {
  if (mod === "saptamana") return { dela: lunea(d), pana: plus(lunea(d), 6) };
  if (mod === "luna") return { dela: utc(d.getUTCFullYear(), d.getUTCMonth(), 1), pana: utc(d.getUTCFullYear(), d.getUTCMonth() + 1, 0) };
  return { dela: d, pana: d };
}
/* aceeași perioadă, cu n ani înainte */
function inUrma(p, n) {
  if (S.mod === "luna") {
    const d = cuAni(p.dela, -n), intreaga = p.pana.getUTCDate() === zileLuna(p.pana.getUTCFullYear(), p.pana.getUTCMonth());
    return { dela: d, pana: intreaga ? perioadaDin("luna", d).pana : cuAni(p.pana, -n) };
  }
  const L = nrZile(p) - 1;
  let d = cuAni(p.dela, -n);
  if (S.mod === "saptamana" || $("#aliniaza").checked) {   // cea mai apropiată dată cu aceeași zi a săptămânii
    let dif = (p.dela.getUTCDay() - d.getUTCDay() + 7) % 7;
    if (dif > 3) dif -= 7;
    d = plus(d, dif);
    return { dela: d, pana: plus(d, L) };
  }
  return { dela: d, pana: S.mod === "interval" ? cuAni(p.pana, -n) : d };
}
const incape = p => p.dela >= minZi && p.pana <= maxZi && p.dela <= p.pana;

function deseneazaCampuri(k) {
  const el = $("#campuri" + k), p = S[k], care = k === "A" ? "prima perioadă" : "a doua perioadă";
  const data = (rol, v, et) => `<input type="date" data-rol="${rol}" aria-label="${et}, ${care}" min="${iso(minZi)}" max="${iso(maxZi)}" value="${iso(v)}" required>`;
  if (S.mod === "luna") {
    const a = p.dela.getUTCFullYear(), l = p.dela.getUTCMonth(), ani = [];
    for (let y = maxZi.getUTCFullYear(); y >= minZi.getUTCFullYear(); y--) ani.push(y);
    el.innerHTML = `<select data-rol="luna" aria-label="Luna, ${care}">${LUNI.map((n, i) => `<option value="${i}"${i === l ? " selected" : ""}${utc(a, i, 1) > maxZi ? " disabled" : ""}>${n}</option>`).join("")}</select>
      <select data-rol="an" aria-label="Anul, ${care}">${ani.map(y => `<option${y === a ? " selected" : ""}>${y}</option>`).join("")}</select>`;
  } else if (S.mod === "interval") {
    el.innerHTML = `<span class="capat"><span>de la</span>${data("dela", p.dela, "De la")}</span><span class="capat"><span>până la</span>${data("pana", p.pana, "Până la")}</span>`;
  } else {
    el.innerHTML = data("zi", p.dela, S.mod === "zi" ? "Ziua" : "O zi din săptămână");
  }
}
function deseneazaTexte() {
  for (const k of ["A", "B"]) {
    const p = S[k], n = nrZile(p);
    let t = "";
    if (S.mod === "zi") t = ZILE[p.dela.getUTCDay()];
    else if (S.mod === "saptamana") t = `${nume(p)}${n < 7 ? `, ${cateZile(n)}` : ", luni–duminică"}`;
    else if (S.mod === "interval") t = `${cateZile(n)}, de ${ZILE[p.dela.getUTCDay()]} până ${ZILE[p.pana.getUTCDay()]}`;
    else if (n < zileLuna(p.dela.getUTCFullYear(), p.dela.getUTCMonth())) t = `${nume(p)}, luna nu e întreagă`;
    $("#citit" + k).textContent = t;
  }
  for (const b of $$("[data-ani]")) {
    const p = inUrma(S.A, +b.dataset.ani);
    b.disabled = !incape(p);
    b.setAttribute("aria-pressed", String(+p.dela === +S.B.dela && +p.pana === +S.B.pana));
  }
  $("#bifaZi").hidden = !["zi", "interval"].includes(S.mod);
}
function campSchimbat(k, e) {
  const rol = e.target.dataset.rol;
  if (!rol) return;
  let p = { ...S[k] }, mutat = false;
  if (rol === "luna" || rol === "an") {
    let a = +$(`#campuri${k} [data-rol=an]`).value, l = +$(`#campuri${k} [data-rol=luna]`).value;
    if (utc(a, l, 1) > maxZi) l = maxZi.getUTCMonth();
    p = perioadaDin("luna", utc(a, l, 1));
  } else {
    if (!e.target.value) return;                      // dată incompletă, în curs de scriere
    const d = din(e.target.value);
    if (d < minZi || d > maxZi) return eroare(`Alege o dată între ${lung(minZi)} și ${lung(maxZi)}.`);
    if (S.mod === "interval") {
      const L = nrZile(p) - 1;
      p[rol] = d;
      if (p.dela > p.pana) {                          // capătul celălalt se mută, iar lungimea rămâne aceeași
        if (rol === "dela") p.pana = plus(d, L); else p.dela = plus(d, -L);
        mutat = true;
      }
    } else p = perioadaDin(S.mod, d);
  }
  // cât timp a doua perioadă urmează prima (un buton e apăsat), se mută odată cu ea
  const legat = k === "A" && $$("[data-ani]").find(b => b.getAttribute("aria-pressed") === "true");
  S[k] = taie(p);
  if (legat) {
    const q = inUrma(S.A, +legat.dataset.ani);
    if (incape(q)) S.B = q;
  }
  if (rol === "luna" || rol === "an" || legat || mutat) { deseneazaCampuri("A"); deseneazaCampuri("B"); }
  document.querySelector(`#campuri${k} [data-rol=${rol}]`)?.focus();
  actualizeaza();
}
function eroare(t) {
  $("#eroare").textContent = t || "";
  $("#eroare").hidden = !t;
  if (t) $("#rezultat").hidden = true;
}

/* ---------- concluzia ---------- */
const majuscula = s => s[0].toUpperCase() + s.slice(1);
function concluzie(a, b) {
  const o = D.orase.find(x => x.id === S.oras).nume, na = nume(S.A), nb = nume(S.B);
  const dt = rot(a.med - b.med, 1);
  let t = `${o}, ${na}: `;
  t += Math.abs(dt) < 0.3 ? `aproape la fel de cald ca în ${nb}` : `cu ${nr(Math.abs(dt))}° mai ${dt > 0 ? "cald" : "rece"} decât în ${nb}`;
  if (S.mod === "zi") t = t.replace("ca în", "ca pe").replace("decât în", "decât pe");
  else if (!eLunaIntreaga(S.B) || S.mod !== "luna") t = t.replace(" în " + nb, " " + (nb.includes(" – ") || /^\d/.test(nb) ? "în perioada " : "în ") + nb);
  const parti = [];
  if (S.mod === "zi") {
    for (const [m, ce, u] of [["ploaie", "ploaie", "mm"], ["ninsoare", "ninsoare", "cm"]]) {
      if (a[m] < 0.1 && b[m] < 0.1) continue;
      parti.push(`${ce} ${nr(a[m])} ${u} față de ${nr(b[m])} ${u}`);
    }
    if (!parti.length) parti.push("fără ploaie sau ninsoare în ambele zile");
  } else {
    const fraza = (m, ce) => {
      const d = a[m] - b[m];
      return d === 0 ? `tot atâtea zile cu ${ce}` : `${cateZile(Math.abs(d))} cu ${ce} ${d > 0 ? "în plus" : "în minus"}`;
    };
    parti.push(fraza("zile_ploaie", "ploaie"));
    if (a.zile_ninsoare || b.zile_ninsoare) parti.push(fraza("zile_ninsoare", "ninsoare"));
  }
  return `${t}, ${parti.join(" și ")}.`;
}
function nota() {
  const n = [], za = nrZile(S.A), zb = nrZile(S.B);
  if (za !== zb) n.push(`Perioadele nu au aceeași lungime (${cateZile(za)} și ${cateZile(zb)}), deci totalurile de ploaie și ninsoare nu sunt direct comparabile.`);
  const f = din(D.stare.final_pana_la);
  if (S.A.pana > f || S.B.pana > f) n.push(`Zilele de după ${lung(f)} sunt provizorii și se corectează automat în câteva zile.`);
  return n.join(" ");
}

/* cât de mari trebuie să fie diferențele ca să conteze; cifrele vin din comparația cu stațiile meteo, 2023-2025 */
function precizie() {
  const n = Math.max(nrZile(S.A), nrZile(S.B));
  const cat = S.mod === "saptamana" ? "o săptămână" : S.mod === "luna" ? "o lună" : cateZile(n);
  if (n === 1) return "Cât de sigur e pentru o zi: la temperatură contează diferențele de la 2°. Ploaia și ninsoarea sunt orientative: când apar aici, stațiile meteo confirmă ploaia în circa 6 din 10 cazuri și ninsoarea în circa 7 din 10.";
  if (n <= 10) return `Cât de sigur e pentru ${cat}: contează diferențele de la 1° la temperatură, de la 2 zile sau 10 mm la ploaie și de la 2 zile la ninsoare. Sub aceste valori, vremea a fost asemănătoare.`;
  if (n <= 31) return `Cât de sigur e pentru ${cat}: contează diferențele de la 1° la temperatură și de la 4 zile la ploaie sau ninsoare. Sub aceste valori, vremea a fost asemănătoare.`;
  return "La perioade mai lungi de o lună, temperaturile sunt potrivite pentru comparații. La ploaie și ninsoare, diferențele de câteva zile nu sunt concludente.";
}

/* ---------- tabelul principal ---------- */
function tabel(a, b, ma, mb) {
  const la_fel = acelasiCalendar(), R = D.normale[S.ref], et = `${R.din}–${R.pana}`;
  const cap = `<thead><tr><th scope="col"><span class="ascuns">Măsura</span></th>
    <th scope="col"><i class="cheie a"></i>${nume(S.A)}</th><th scope="col"><i class="cheie b"></i>${nume(S.B)}</th><th scope="col">Diferență</th>
    ${la_fel ? `<th scope="col"><i class="cheie m"></i>Media ${et}</th>` : `<th scope="col"><i class="cheie m"></i>Media ${et}, prima perioadă</th><th scope="col"><i class="cheie m"></i>Media ${et}, a doua perioadă</th>`}</tr></thead>`;
  const unaZi = S.mod === "zi";
  const randuri = MASURI.filter(m => !(unaZi && m.id.startsWith("zile_"))).map(m => {
    const v = (r, z = m.z) => nr(r[m.id], z) + m.u;
    const x = r => m.id === "max" && !unaZi ? `<small>vârf ${nr(r.varf[0])}°, ${scurt(r.varf[1])}</small>`
      : m.id === "min" && !unaZi ? `<small>cel mai jos ${nr(r.fund[0])}°, ${scurt(r.fund[1])}</small>` : "";
    const nm = unaZi ? { max: "Maxima", min: "Minima", med: "Media zilei" }[m.id] || m.nume : m.nume;
    return `<tr><th scope="row">${nm}</th><td>${v(a)}${x(a)}</td><td>${v(b)}${x(b)}</td><td class="dif">${semn(rot(a[m.id], m.z) - rot(b[m.id], m.z), m.z)}${m.u}</td><td class="medie">${v(ma, m.zm ?? m.z)}</td>${la_fel ? "" : `<td class="medie">${v(mb, m.zm ?? m.z)}</td>`}</tr>`;
  });
  $("#tabel").innerHTML = cap + `<tbody>${randuri.join("")}</tbody>`;
}

/* ---------- fâșiile: abaterea fiecărei zile de la media multianuală ---------- */
const RECE = ["#efefef", "#b6d5f8", "#84b9f3", "#338ced", "#1757ac"], CALD = ["#efefef", "#f7c6c1", "#f29a93", "#dc5a50", "#b3261e"];
function culoare(d) {
  const s = d < 0 ? RECE : CALD, x = Math.min(Math.abs(d) / 10, 1) * 4, i = Math.min(Math.floor(x), 3), f = x - i;
  const c = h => [1, 3, 5].map(j => parseInt(h.slice(j, j + 2), 16)), p = c(s[i]), q = c(s[i + 1]);
  return `rgb(${p.map((v, j) => Math.round(v + (q[j] - v) * f)).join()})`;
}
function fasii(sa, sb, na, nb) {
  const N = Math.max(sa.zile.length, sb.zile.length);
  $("#fasii").innerHTML = [["a", S.A, sa, na], ["b", S.B, sb, nb]].map(([k, p, s, n]) => {
    const d = s.med.map((v, i) => v - n.med[i]), cald = d.filter(x => x > 0).length;
    const gol = N > 120 ? 0 : 0.06;
    return `<div class="fasie"><p><i class="cheie ${k}"></i>${nume(p)}</p>
      <svg viewBox="0 0 ${N} 1" preserveAspectRatio="none" role="img" aria-label="${nume(p)}: ${cateZile(cald)} mai calde decât media multianuală, din ${d.length}">${d.map((x, i) => `<rect x="${i}" width="${1 - gol + (gol ? 0 : 0.02)}" height="1" fill="${culoare(x)}"><title>${lung(s.zile[i])}: ${nr(s.med[i])}°, ${semn(x)}° față de medie</title></rect>`).join("")}</svg></div>`;
  }).join("");
}

/* ---------- grafice ---------- */
function pasi(min, max, n = 5) {
  const b = (max - min || 1) / n, m = 10 ** Math.floor(Math.log10(b)), pas = [1, 2, 5, 10].map(x => x * m).find(x => x >= b);
  const out = [];
  for (let v = Math.floor(min / pas) * pas; v < max + pas; v += pas) out.push(+v.toFixed(6));
  return out;
}
function legenda(sel, cuMedie) {
  const R = D.normale[S.ref];
  $(sel).innerHTML = `<span><i class="cheie a"></i>${nume(S.A)}</span><span><i class="cheie b"></i>${nume(S.B)}</span>` +
    (cuMedie ? `<span><i class="cheie m"></i>Media ${R.din}–${R.pana}</span>` : "");
}
function grafic(sel, tip, va, vb, vm, za, zb, u) {
  const el = $(sel), W = Math.max(el.clientWidth, 280), H = W < 560 ? 220 : 280, m = { s: 40, d: 8, t: 10, j: 26 };
  const N = Math.max(va.length, vb.length), toate = [...va, ...vb, ...(vm || [])];
  const ys = pasi(tip === "bare" ? 0 : Math.min(...toate), Math.max(...toate, tip === "bare" ? 1 : -99));
  const y0 = ys[0], y1 = ys[ys.length - 1], pw = W - m.s - m.d, banda = pw / N;
  const X = i => m.s + banda * (i + 0.5), Y = v => H - m.j - (v - y0) / (y1 - y0) * (H - m.j - m.t);
  let g = ys.map(v => `<line x1="${m.s}" x2="${W - m.d}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v === 0 ? "#8aa1ab" : "#dfe8ec"}"/><text x="${m.s - 8}" y="${Y(v) + 4}" text-anchor="end">${nr(v, v % 1 ? 1 : 0)}</text>`).join("");

  // axa de jos: datele primei perioade; dacă a doua are alt calendar, numărul zilei
  const la_fel = acelasiCalendar(), zile = va.length >= vb.length ? za : zb, maxEt = Math.floor(pw / 62), pas = Math.max(1, Math.ceil(N / maxEt));
  for (let i = 0; i < N; i += pas) g += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${la_fel ? scurt(zile[i]) : "ziua " + (i + 1)}</text>`;

  if (tip === "linii") {
    const linie = v => v.map((x, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(x).toFixed(1)}`).join("");
    const gros = N > 120 ? 1.4 : 2;
    g += `<path d="${linie(vm)}" fill="none" stroke="#50676f" stroke-width="1.5" stroke-dasharray="6 4"/>
      <path d="${linie(vb)}" fill="none" stroke="#f47230" stroke-width="${gros}" stroke-linejoin="round"/><path d="${linie(va)}" fill="none" stroke="#257de0" stroke-width="${gros}" stroke-linejoin="round"/>`;
  } else {
    const gol = banda > 9 ? 2 : 0, w = Math.max(Math.min((banda * 0.78 - gol) / 2, 22), 0.6), baza = Y(0);
    const bara = (v, x, c) => {
      if (!(v >= 0.05)) return "";
      const h = baza - Y(v), r = Math.min(3, w / 2, h);
      return `<path d="M${x} ${baza}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z" fill="${c}"/>`;
    };
    for (let i = 0; i < N; i++) g += bara(va[i], X(i) - w - gol / 2, "#257de0") + bara(vb[i], X(i) + gol / 2, "#f47230");
  }
  g += `<line class="cursor" y1="${m.t}" y2="${H - m.j}" stroke="#10303d" visibility="hidden"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" tabindex="0" aria-label="${el.closest("section").querySelector("h2").textContent}: ${nume(S.A)} și ${nume(S.B)}. Folosește săgețile stânga și dreapta pentru fiecare zi.">${g}</svg><div class="indiciu" hidden></div>`;

  const svg = el.firstElementChild, ind = el.lastElementChild, cur = svg.querySelector(".cursor");
  let ales = -1;
  const arata = i => {
    ales = i = Math.max(0, Math.min(N - 1, i));
    const rand = (k, z, v) => v === undefined ? "" : `<div><i class="cheie ${k}"></i>${z ? `${ZILE[z.getUTCDay()].slice(0, 2)}, ${scurt(z)} ${z.getUTCFullYear()}` : "Media multianuală"}<b>${nr(v)}${u}</b></div>`;
    ind.innerHTML = rand("a", za[i], va[i]) + rand("b", zb[i], vb[i]) + (vm && vm[i] !== undefined ? rand("m", null, vm[i]) : "");
    ind.hidden = false;
    cur.setAttribute("x1", X(i)); cur.setAttribute("x2", X(i)); cur.setAttribute("visibility", "visible");
    const l = ind.offsetWidth;
    ind.style.left = Math.max(0, Math.min(W - l, X(i) > W / 2 ? X(i) - l - 12 : X(i) + 12)) + "px";
  };
  const ascunde = () => { ind.hidden = true; cur.setAttribute("visibility", "hidden"); };
  svg.onpointermove = svg.onpointerdown = e => arata(Math.floor(((e.clientX - svg.getBoundingClientRect().left) - m.s) / banda));
  svg.onpointerleave = svg.onblur = ascunde;
  svg.onkeydown = e => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); arata(ales + d); } else if (e.key === "Escape") ascunde();
  };
}

/* ---------- toate orașele ---------- */
function tabelOrase() {
  const col = [["nume", "Oraș"], ["med", "Temperatura medie"], ["ploaie", "Ploaie"], ["zile_ploaie", "Zile cu ploaie"], ["ninsoare", "Ninsoare"], ["zile_ninsoare", "Zile cu ninsoare"]]
    .filter(c => S.mod !== "zi" || !c[0].startsWith("zile_"));
  const unit = Object.fromEntries(MASURI.map(m => [m.id, m]));
  if (!col.some(c => c[0] === S.sort)) { S.sort = "nume"; S.sens = 1; }
  const r = D.orase.map(o => {
    const a = rezumat(serie(o.id, S.A)), b = rezumat(serie(o.id, S.B)), x = { id: o.id, nume: o.nume };
    for (const [c] of col.slice(1)) x[c] = rot(a[c], unit[c].z) - rot(b[c], unit[c].z);
    return x;
  }).sort((p, q) => S.sens * (S.sort === "nume" ? p.nume.localeCompare(q.nume, "ro") : p[S.sort] - q[S.sort]) || p.nume.localeCompare(q.nume, "ro"));
  $("#expOrase").textContent = `Diferența dintre ${nume(S.A)} și ${nume(S.B)}. Apasă pe un oraș ca să-l deschizi sau pe un titlu ca să ordonezi.`;
  $("#orase").innerHTML = `<thead><tr>${col.map(([c, n]) => `<th scope="col"${S.sort === c ? ` aria-sort="${S.sens > 0 ? "ascending" : "descending"}"` : ""}><button type="button" data-sort="${c}">${n}</button></th>`).join("")}</tr></thead><tbody>${r.map(x =>
    `<tr${x.id === S.oras ? ' class="ales"' : ""}><th scope="row"><button type="button" data-oras="${x.id}">${x.nume}</button></th>${col.slice(1).map(([c]) => `<td>${semn(x[c], unit[c].z)}${unit[c].u}</td>`).join("")}</tr>`).join("")}</tbody>`;
}

/* ---------- desenarea completă ---------- */
function actualizeaza() {
  eroare("");
  deseneazaTexte();
  const sa = serie(S.oras, S.A), sb = serie(S.oras, S.B), na = normala(S.oras, S.A), nb = normala(S.oras, S.B);
  const a = rezumat(sa), b = rezumat(sb);
  $("#rezultat").hidden = false;
  $("#concluzie").textContent = concluzie(a, b);
  $("#nota").textContent = nota();
  $("#precizie").textContent = precizie();
  tabel(a, b, rezumat(na, true), rezumat(nb, true));

  const serii = Math.max(sa.zile.length, sb.zile.length) > 1;
  $("#secFasii").hidden = $("#secTemp").hidden = !serii;
  $("#secPloaie").hidden = !serii || !(a.ploaie >= 0.1 || b.ploaie >= 0.1);
  $("#secZapada").hidden = !serii || !(a.ninsoare >= 0.1 || b.ninsoare >= 0.1);
  if (serii) {
    fasii(sa, sb, na, nb);
    // linia mediei aparține perioadei mai lungi
    const nm = sa.zile.length >= sb.zile.length ? na : nb;
    legenda("#legTemp", true);
    grafic("#gTemp", "linii", sa[S.temp], sb[S.temp], nm[S.temp], sa.zile, sb.zile, "°");
    if (!$("#secPloaie").hidden) { legenda("#legPloaie"); grafic("#gPloaie", "bare", sa.ploaie, sb.ploaie, null, sa.zile, sb.zile, " mm"); }
    if (!$("#secZapada").hidden) { legenda("#legZapada"); grafic("#gZapada", "bare", sa.ninsoare, sb.ninsoare, null, sa.zile, sb.zile, " cm"); }
  }
  tabelOrase();
  const q = new URLSearchParams({ oras: S.oras, mod: S.mod, a: iso(S.A.dela) + "_" + iso(S.A.pana), b: iso(S.B.dela) + "_" + iso(S.B.pana) });
  history.replaceState(null, "", "#" + q);
}
function schimbaMod(mod) {
  S.mod = mod;
  const ancora = S.A.pana;
  S.A = mod === "interval" ? S.A : taie(perioadaDin(mod, ancora));
  const b = inUrma(S.A, 1);
  S.B = incape(b) ? b : S.A;
  deseneazaCampuri("A"); deseneazaCampuri("B");
  actualizeaza();
}
function alegeOras(id, sus) {
  S.oras = id;
  $("#oras").value = id;
  actualizeaza();
  if (sus) { $("#oras").focus({ preventScroll: true }); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
}
/* o adresă salvată sau trimisă deschide aceeași comparație */
function dinAdresa() {
  const q = new URLSearchParams(location.hash.slice(1));
  if (D.orase.some(o => o.id === q.get("oras"))) S.oras = q.get("oras");
  const per = s => {
    const [x, y] = (s || "").split("_"), ok = /^\d{4}-\d\d-\d\d$/;
    if (!ok.test(x) || !ok.test(y)) return null;
    const p = { dela: din(x), pana: din(y) };
    return incape(p) ? p : null;
  };
  const a = per(q.get("a")), b = per(q.get("b"));
  if (a && b && ["zi", "saptamana", "luna", "interval"].includes(q.get("mod"))) { S.mod = q.get("mod"); S.A = a; S.B = b; }
}

async function porneste() {
  const ia = async f => {
    const r = await fetch("data/" + f, { cache: "no-cache" });
    if (!r.ok) throw new Error(f + ": " + r.status);
    return r.json();
  };
  try {
    D.stare = await ia("stare.json");
    minZi = din(D.stare.prima_zi); maxZi = din(D.stare.ultima_zi);
    const ani = [];
    for (let y = minZi.getUTCFullYear(); y <= maxZi.getUTCFullYear(); y++) ani.push(y);
    const [orase, normale, ...z] = await Promise.all([ia("locatii.json"), ia("normale.json"), ...ani.map(y => ia(`zile-${y}.json`))]);
    ani.forEach((y, i) => { D.ani[y] = z[i]; });
    D.orase = orase; D.normale = normale;
  } catch (e) {
    console.error(e);
    return eroare(location.protocol === "file:"
      ? "Site-ul trebuie deschis printr-un server web, nu direct din fișier. Pașii sunt în GHID-PREDARE.md."
      : "Datele meteo nu s-au încărcat. Verifică conexiunea și reîncarcă pagina.");
  }

  $("#oras").innerHTML = [...D.orase].sort((a, b) => a.nume.localeCompare(b.nume, "ro")).map(o => `<option value="${o.id}">${o.nume}</option>`).join("");
  $("#refLung").textContent = `${D.normale.lung.din}–${D.normale.lung.pana}`;
  $("#stare").textContent = `Date până la ${lung(maxZi)}`;
  if (Date.now() - new Date(D.stare.actualizat) > 3 * ZI) $("#stare").textContent += ". Actualizarea automată nu a mai rulat de peste 3 zile.";

  // la deschidere: ultima lună încheiată, față de anul trecut
  const l = maxZi.getUTCDate() === zileLuna(maxZi.getUTCFullYear(), maxZi.getUTCMonth()) ? maxZi : utc(maxZi.getUTCFullYear(), maxZi.getUTCMonth(), 0);
  S.A = perioadaDin("luna", l); S.B = inUrma(S.A, 1);
  dinAdresa();
  $("#oras").value = S.oras;
  $(`[name=mod][value=${S.mod}]`).checked = true;
  $(`[name=ref][value=${S.ref}]`).checked = $(`[name=temp][value=${S.temp}]`).checked = true;

  $("#comenzi").onsubmit = e => e.preventDefault();
  $("#oras").onchange = e => alegeOras(e.target.value);
  $("#campuriA").onchange = e => campSchimbat("A", e);
  $("#campuriB").onchange = e => campSchimbat("B", e);
  $$("[name=mod]").forEach(r => { r.onchange = () => schimbaMod(r.value); });
  $$("[name=ref]").forEach(r => { r.onchange = () => { S.ref = r.value; actualizeaza(); }; });
  $$("[name=temp]").forEach(r => { r.onchange = () => { S.temp = r.value; actualizeaza(); }; });
  $$("[data-ani]").forEach(b => { b.onclick = () => { S.B = inUrma(S.A, +b.dataset.ani); deseneazaCampuri("B"); actualizeaza(); }; });
  $("#aliniaza").onchange = () => {
    const b = $$("[data-ani]").find(x => x.getAttribute("aria-pressed") === "true");
    if (b) { const q = inUrma(S.A, +b.dataset.ani); if (incape(q)) { S.B = q; deseneazaCampuri("B"); } }
    actualizeaza();
  };
  $("#orase").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.oras) return alegeOras(b.dataset.oras, true);
    S.sens = S.sort === b.dataset.sort ? -S.sens : b.dataset.sort === "nume" ? 1 : -1;
    S.sort = b.dataset.sort;
    tabelOrase();
    $(`[data-sort=${S.sort}]`).focus();
  };
  addEventListener("hashchange", () => {
    dinAdresa();
    $("#oras").value = S.oras;
    $(`[name=mod][value=${S.mod}]`).checked = true;
    deseneazaCampuri("A"); deseneazaCampuri("B");
    actualizeaza();
  });
  let t, lat = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== lat) { lat = innerWidth; clearTimeout(t); t = setTimeout(actualizeaza, 150); } });

  deseneazaCampuri("A"); deseneazaCampuri("B");
  actualizeaza();
}
porneste();
