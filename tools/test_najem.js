// Testy podkladu pro nové nájemné: node tools/test_najem.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const N = require("../js/najem.js");

// Čísla jsou smyšlená, jen kopírují postup výpočtu (aktuální nájem × index, Kč/m² × plocha).
const cpi = { stazeno: "2026-11-15", posledni_mesic: "2026-10", mesice: [{ m: "2026-09", idx: 105.0 }, { m: "2026-10", idx: 106.1 }] };
const byt = { id: "a", nazev: "A", plocha_m2: 100 };
const data = {
  byty: [byt, { id: "b", nazev: "B", plocha_m2: 50 }],
  pronajmy: [
    { byt_id: "a", najemce: "X", od: "2025-01-01", do: "2027-01-31", najem_mesic: 30000, typ: "smlouva" },
    { byt_id: "b", najemce: "Y", od: "2025-01-01", do: "2026-12-31", najem_mesic: 20000, typ: "smlouva" },
  ],
  najem_trh: [
    { id: 1, byt_id: "a", datum: "2026-04-01", zdroj: "deloitte", kc_m2: 400 },
    { id: 2, byt_id: "a", datum: "2026-07-01", zdroj: "deloitte", kc_m2: 450 },
    { id: 3, byt_id: "a", datum: "2026-07-01", zdroj: "mf", kc_m2: 420, poznamka: "novostavba" },
  ],
  najem_navrhy: [],
};

// poslední index
assert.strictEqual(N.posledniIndex(cpi).idx, 106.1);
assert.strictEqual(N.posledniIndex(null), null);

// podklad: inflace 30000 × 1,061 = 31830; trh: nejnovější údaj z každého zdroje
const p = N.podklad(byt, data, cpi, "2026-11-17");
assert.strictEqual(p.akt.najem, 30000);
assert.strictEqual(p.akt.kcM2, 300);
const inf = p.varianty.find((v) => v.klic === "inflace");
assert.strictEqual(inf.castka, 31830);
assert.ok(Math.abs(inf.rozdil - 0.061) < 1e-9);
const del = p.varianty.find((v) => v.klic === "deloitte");
assert.strictEqual(del.kcM2, 450); // starší údaj (400) se nepoužije
assert.strictEqual(del.castka, 45000);
assert.strictEqual(p.varianty.find((v) => v.klic === "mf").castka, 42000);
assert.strictEqual(del.stare, true); // 1. 7. → 17. 11. = 139 dní > 135 → zastaralé
assert.strictEqual(p.varianty.find((v) => v.klic === "mf").stare, true);
const cerstve = N.podklad(byt, data, cpi, "2026-08-15");
assert.strictEqual(cerstve.varianty.find((v) => v.klic === "deloitte").stare, false);

// konec smlouvy: A končí za 75 dní → k řešení; B za 44 dní taky, ale dřív
assert.strictEqual(p.akt.dnuDoKonce, 75);
assert.strictEqual(p.kReseni, true);
assert.strictEqual(N.podklad(byt, data, cpi, "2026-05-01").kReseni, false);
const poradi = N.poradiPodleKonce(data, cpi, "2026-11-17").map((x) => x.byt.id);
assert.deepStrictEqual(poradi, ["b", "a"]);

// byt bez tržních dat: jen inflace, bez pádu
const pb = N.podklad(data.byty[1], data, cpi, "2026-11-17");
assert.deepStrictEqual(pb.varianty.map((v) => v.klic), ["inflace"]);
assert.strictEqual(pb.varianty[0].castka, 21220);

// byt bez smlouvy: nic nepočítá z nájmu, ale nespadne
const bez = N.podklad({ id: "z", plocha_m2: 40 }, { ...data, byty: [], najem_trh: [{ byt_id: "z", datum: "2026-10-01", zdroj: "mf", kc_m2: 500 }] }, cpi, "2026-11-17");
assert.strictEqual(bez.akt, null);
assert.strictEqual(bez.varianty.length, 1);
assert.strictEqual(bez.varianty[0].castka, 20000);
assert.strictEqual(bez.varianty[0].rozdil, null);

// návrh: nejnovější podle data platnosti; rozdíl proti nynějšímu nájmu
const s2 = { ...data, najem_navrhy: [
  { id: 1, byt_id: "a", plati_od: "2026-01-01", navrh: 31000, stav: "odeslano" },
  { id: 2, byt_id: "a", plati_od: "2027-02-01", navrh: 33000, stav: "navrh" },
] };
const pn = N.podklad(byt, s2, cpi, "2026-11-17");
assert.strictEqual(pn.navrh.navrh, 33000);
assert.ok(Math.abs(pn.navrhRozdil - 0.1) < 1e-9);
assert.strictEqual(pn.navrhKcM2, 330);
assert.strictEqual(pn.vyreseno, false);
assert.strictEqual(pn.kReseni, true);
// schválený návrh s budoucím datem → už se nehlásí jako „k řešení“
const s3 = { ...data, najem_navrhy: [{ id: 3, byt_id: "a", plati_od: "2027-02-01", navrh: 33000, stav: "schvaleno" }] };
const ps = N.podklad(byt, s3, cpi, "2026-11-17");
assert.strictEqual(ps.vyreseno, true);
assert.strictEqual(ps.kReseni, false);
// tržní variantě zůstane id řádku (kvůli úpravě v aplikaci)
assert.strictEqual(p.varianty.find((v) => v.klic === "mf").id, 3);

// stáří dat ČSÚ
assert.strictEqual(N.stavCpi(cpi, "2026-11-17").ok, true);
assert.strictEqual(N.stavCpi(cpi, "2027-02-01").ok, false);
assert.strictEqual(N.stavCpi(null, "2026-11-17").ok, false);

// soubor, který stahuje Actions, má očekávaný tvar
const f = path.join(__dirname, "..", "indexy", "najemne-cpi.json");
if (fs.existsSync(f)) {
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.ok(j.mesice.length > 60 && j.stazeno && j.posledni_mesic);
  assert.strictEqual(j.mesice[j.mesice.length - 1].m, j.posledni_mesic);
  assert.ok(N.posledniIndex(j).idx > 90 && N.posledniIndex(j).idx < 160);
}

// termíny čtvrtletních dat: 20. 2., 5., 8., 11.
const tr = (datum) => (datum ? [{ byt_id: "a", datum, zdroj: "mf", kc_m2: 400 }] : []);
let tt = N.terminyTrhu(tr("2026-10-01"), "2026-11-17");
assert.strictEqual(tt.posledni, "2026-08-20");
assert.strictEqual(tt.dalsi, "2026-11-20");
assert.strictEqual(tt.dniDoDalsiho, 3);
assert.strictEqual(tt.splatne, false); // zapsáno 1. 10., termín 20. 8. je už pokrytý
tt = N.terminyTrhu(tr("2026-10-01"), "2026-11-21"); // termín 20. 11. nastal, zápis z 1. 10. je starý
assert.strictEqual(tt.posledni, "2026-11-20");
assert.strictEqual(tt.splatne, true);
tt = N.terminyTrhu(tr("2026-11-10"), "2026-11-21"); // zápis krátce před termínem se počítá
assert.strictEqual(tt.splatne, false);
tt = N.terminyTrhu(tr("2026-11-01"), "2026-11-21"); // víc než 14 dní před termínem už ne
assert.strictEqual(tt.splatne, true);
assert.strictEqual(N.terminyTrhu([], "2026-11-17").splatne, true);
tt = N.terminyTrhu(tr("2026-11-25"), "2027-01-05"); // přechod roku
assert.strictEqual(tt.posledni, "2026-11-20");
assert.strictEqual(tt.dalsi, "2027-02-20");
assert.strictEqual(tt.splatne, false);

// ---- inflační doložka (zvýšení po prvním roce; počítá se jen inflace nájmů)
const sm = (extra = {}) => ({ byt_id: "d", najemce: "X", od: "2026-01-01", do: "2027-12-31", najem_mesic: 22000, typ: "smlouva", inflacni_dolozka: true, ...extra });
const dd = (pron, navrhy = []) => ({ byty: [{ id: "d", nazev: "D", plocha_m2: 50 }], pronajmy: pron, najem_trh: [], najem_navrhy: navrhy, hypoteky: [] });
const byD = (x) => x.byty[0];
assert.strictEqual(N.MESICE_ZACIT, 3);
assert.strictEqual(N.DNI_ODESLAT, 30);

// 2letá smlouva od 1. 1. 2026: zvýšení lze od 1. 1. 2027, začít 3 měsíce předem (1. 10.), odeslat 30 dní předem (2. 12.)
const d0 = dd([sm()]);
let dl = N.dolozka(byD(d0), d0, cpi, "2026-11-17");
assert.strictEqual(dl.datum, "2027-01-01");
assert.strictEqual(dl.zacit, "2026-10-01");
assert.strictEqual(dl.odeslat, "2026-12-02");
assert.strictEqual(dl.dniDoDatumu, 45);
assert.strictEqual(dl.dniDoOdeslani, 15);
assert.strictEqual(dl.kReseni, true);
assert.strictEqual(dl.poTerminu, false);
assert.strictEqual(dl.vyreseno, false);
// po termínu odeslání
dl = N.dolozka(byD(d0), d0, cpi, "2026-12-05");
assert.strictEqual(dl.poTerminu, true);
// před začátkem řešení se nehlásí, od prvního dne ano
dl = N.dolozka(byD(d0), d0, cpi, "2026-09-30");
assert.strictEqual(dl.kReseni, false);
dl = N.dolozka(byD(d0), d0, cpi, "2026-10-01");
assert.strictEqual(dl.kReseni, true);
// smlouva začínající uprostřed roku: první výročí
const dm = dd([sm({ od: "2026-06-01", do: "2028-05-31" })]);
dl = N.dolozka(byD(dm), dm, cpi, "2026-11-17");
assert.strictEqual(dl.datum, "2027-06-01");
assert.strictEqual(dl.zacit, "2027-03-01");
assert.strictEqual(dl.kReseni, false);
// 29. 2. + 1 rok = 28. 2.
const dy = dd([sm({ od: "2028-02-29", do: "2030-02-28" })]);
assert.strictEqual(N.dolozka(byD(dy), dy, cpi, "2028-03-01").datum, "2029-02-28");
// začátek řešení na konci měsíce: 31. 5. − 3 měsíce = 28. 2.
const dk = dd([sm({ zvyseni_od: "2027-05-31" })]);
assert.strictEqual(N.dolozka(byD(dk), dk, cpi, "2026-11-17").zacit, "2027-02-28");
// ručně zadané datum má přednost
const dz = dd([sm({ zvyseni_od: "2027-02-01" })]);
assert.strictEqual(N.dolozka(byD(dz), dz, cpi, "2026-11-17").datum, "2027-02-01");
// roční smlouva: do jejího konce už zvýšení nenastane
const d1 = dd([sm({ do: "2026-12-31" })]);
assert.strictEqual(N.dolozka(byD(d1), d1, cpi, "2026-11-17"), null);
// bez doložky nic
const dn = dd([sm({ inflacni_dolozka: false })]);
assert.strictEqual(N.dolozka(byD(dn), dn, cpi, "2026-11-17"), null);
// vyřešeno: schválený návrh k datu zvýšení, nebo už platící dodatek
const dv = dd([sm()], [{ id: 1, byt_id: "d", plati_od: "2027-01-01", navrh: 23000, stav: "schvaleno" }]);
assert.strictEqual(N.dolozka(byD(dv), dv, cpi, "2026-11-17").vyreseno, true);
assert.strictEqual(N.dolozka(byD(dv), dv, cpi, "2026-11-17").kReseni, false);
const dv2 = dd([sm(), sm({ od: "2027-01-01", typ: "dodatek", najem_mesic: 23000 })]);
assert.strictEqual(N.dolozka(byD(dv2), dv2, cpi, "2026-11-17").vyreseno, true);
const dnv = dd([sm()], [{ id: 1, byt_id: "d", plati_od: "2027-01-01", navrh: 23000, stav: "navrh" }]);
assert.strictEqual(N.dolozka(byD(dnv), dnv, cpi, "2026-11-17").vyreseno, false); // jen návrh nestačí

// podklad: inflace nájmů (+6,1 %), žádná obecná inflace, příznak k řešení
const dp = N.podklad(byD(d0), d0, cpi, "2026-11-17");
assert.strictEqual(dp.varianty.find((v) => v.klic === "inflace").castka, 23342);
assert.strictEqual(dp.varianty.some((v) => v.klic === "obecna"), false);
assert.strictEqual(dp.kReseni, true);

// upozornění a termíny
let up = N.upozorneniDolozky(d0, cpi, "2026-11-17");
assert.strictEqual(up.length, 1);
assert.strictEqual(up[0].uroven, "varovani");
assert.strictEqual(up[0].typ, "dolozka");
assert.strictEqual(N.upozorneniDolozky(d0, cpi, "2026-12-05")[0].uroven, "chyba"); // po termínu odeslání
assert.strictEqual(N.upozorneniDolozky(d0, cpi, "2026-09-30").length, 0);
const tm = N.terminy(d0, cpi, "2026-11-17");
assert.deepStrictEqual(tm.map((x) => x.typ), ["trh", "dolozka-zacit", "dolozka-odeslat", "dolozka", "konec"]); // trh: zmeškaný termín 20. 8., data nikdy nezapsána
assert.ok(tm.every((x, i) => i === 0 || tm[i - 1].datum <= x.datum));
assert.strictEqual(tm.find((x) => x.typ === "dolozka-odeslat").dni, 15);
assert.strictEqual(tm.find((x) => x.typ === "dolozka-zacit").dni, -47);
assert.strictEqual(N.terminy(dv, cpi, "2026-11-17").some((x) => x.typ.startsWith("dolozka")), false); // vyřešené se nehlídá

// ---- barevné období nájmu: skutečnost + plán ze smlouvy / návrhu
const mes = (rok, od, doM, castka) => { const a = []; for (let m = od; m <= doM; m++) a.push({ byt_id: "d", mesic: `${rok}-${String(m).padStart(2, "0")}-01`, castka }); return a; };
const bd = (pron, navrhy, najemne) => ({ byty: [{ id: "d", nazev: "D", plocha_m2: 50 }], pronajmy: pron, najem_trh: [], najem_navrhy: navrhy, hypoteky: [], najemne });
const b1 = bd([sm()], [{ id: 1, byt_id: "d", plati_od: "2027-01-01", navrh: 23300, stav: "odeslano" }], mes(2026, 1, 10, 22000));
let bv = N.barvyNajmu(byD(b1), b1, cpi, "2026-11-17", 2026, 2027);
assert.strictEqual(bv.mesice["2026-06"].idx, 0);
assert.strictEqual(bv.mesice["2026-06"].plan, false);
assert.strictEqual(bv.mesice["2026-11"].plan, true);        // nynější měsíc bez platby = plán ze smlouvy
assert.strictEqual(bv.mesice["2026-11"].castka, 22000);
assert.strictEqual(bv.mesice["2027-01"].castka, 23300);     // návrh od 1. 1. 2027
assert.strictEqual(bv.mesice["2027-01"].zdroj, "navrh");
assert.strictEqual(bv.mesice["2027-01"].idx, 1);
assert.strictEqual(bv.mesice["2027-12"].idx, 1);
assert.deepStrictEqual(bv.zmeny.map((z) => [z.mesic, z.z, z.na]), [["2027-01", 22000, 23300]]);
// minulé měsíce bez platby se nevybarvují
const b2 = bd([sm()], [], mes(2026, 3, 10, 22000));
bv = N.barvyNajmu(byD(b2), b2, cpi, "2026-11-17", 2026, 2027);
assert.strictEqual(bv.mesice["2026-02"], undefined);
// možné zvýšení podle doložky (nevyřešené): nemění výši, jen příznak od data zvýšení
assert.strictEqual(bv.mesice["2026-12"].mozne, undefined);
assert.strictEqual(bv.mesice["2027-01"].mozne, 23342);
assert.strictEqual(bv.zmeny[0].datum, "2027-01-01");
assert.strictEqual(bv.mesice["2027-01"].castka, 22000);
assert.deepStrictEqual(bv.zmeny.map((z) => [z.mesic, z.mozne === true]), [["2027-01", true]]);
// vyřešené zvýšení už se neukazuje jako „možné“ (je to návrh)
bv = N.barvyNajmu(byD(b1), b1, cpi, "2026-11-17", 2026, 2027);
assert.strictEqual(bv.mesice["2027-02"].mozne, undefined);
// smlouva skončila, nový nájem jen z návrhu (např. prodloužení)
const b3 = bd([sm({ od: "2025-01-01", do: "2026-12-31", najem_mesic: 33600, inflacni_dolozka: false })], [{ id: 2, byt_id: "d", plati_od: "2027-01-01", navrh: 36900, stav: "navrh" }], mes(2026, 1, 10, 33600));
bv = N.barvyNajmu(byD(b3), b3, cpi, "2026-11-17", 2026, 2027);
assert.strictEqual(bv.mesice["2027-03"].castka, 36900);
assert.strictEqual(bv.mesice["2027-03"].stav, "navrh");
assert.strictEqual(bv.zmeny[0].mesic, "2027-01");
// bez čehokoli – prázdno
const b4 = bd([], [], []);
assert.deepStrictEqual(N.barvyNajmu(byD(b4), b4, cpi, "2026-11-17", 2026, 2027), { mesice: {}, zmeny: [] });

// ---- řazení bytů podle nejbližšího termínu; byt k prodeji dole
const pr2 = (id, od, do_, dolozka_ = false, extra = {}) => ({ byt_id: id, najemce: "x", od, do: do_, najem_mesic: 20000, typ: "smlouva", inflacni_dolozka: dolozka_, ...extra });
const dataR = {
  byty: [
    { id: "kbely", nazev: "Kbely", plocha_m2: 50, k_prodeji: true, poradi: 1 },
    { id: "c2", nazev: "C2", plocha_m2: 50, poradi: 2 },
    { id: "brandys", nazev: "Brandys", plocha_m2: 50, poradi: 3 },
    { id: "karlin", nazev: "Karlin", plocha_m2: 50, poradi: 4 },
    { id: "chabry", nazev: "Chabry", plocha_m2: 50, poradi: 5 },
    { id: "nic", nazev: "Nic", plocha_m2: 50, poradi: 6 },
  ],
  pronajmy: [
    pr2("kbely", "2025-01-01", "2026-05-31"),                      // skončila dávno, ale byt se prodává → dole
    pr2("c2", "2026-01-01", "2027-12-31", true),                   // zvýšení k 1. 1. 2027 vyřešené návrhem → řídí konec smlouvy
    pr2("brandys", "2026-09-01", "2028-08-31", true),              // zvýšení 1. 9. 2027
    pr2("karlin", "2026-01-01", "2026-12-31"),                     // konec 31. 12. 2026
    pr2("chabry", "2026-06-01", "2028-05-31", true),               // zvýšení 1. 6. 2027
  ],
  najem_trh: [], hypoteky: [], najemne: [],
  najem_navrhy: [{ id: 1, byt_id: "c2", plati_od: "2027-01-01", navrh: 21000, stav: "odeslano" }],
};
assert.deepStrictEqual(N.seradBytyPodleTerminu(dataR, cpi, "2026-11-17").map((b) => b.id), ["karlin", "chabry", "brandys", "c2", "nic", "kbely"]);
assert.strictEqual(N.nejblizsiTermin(dataR.byty[1], dataR, cpi, "2026-11-17"), "2027-12-31");
assert.strictEqual(N.nejblizsiTermin(dataR.byty[5], dataR, cpi, "2026-11-17"), null);
assert.deepStrictEqual(N.poradiPodleKonce(dataR, cpi, "2026-11-17").map((x) => x.byt.id), ["karlin", "chabry", "brandys", "c2", "nic", "kbely"]);

// ---- čtvrtletní data: při stejném dni vyhrává novější záznam (vyšší id)
const trhDny = [
  { id: 5, byt_id: "a", datum: "2026-11-17", zdroj: "mf", kc_m2: 418 },
  { id: 6, byt_id: "a", datum: "2026-11-17", zdroj: "mf", kc_m2: 418 },
  { id: 10, byt_id: "a", datum: "2026-11-17", zdroj: "mf", kc_m2: 523 },
  { id: 7, byt_id: "a", datum: "2026-11-17", zdroj: "mf", kc_m2: 418 },
];
assert.strictEqual(N.poslednTrh(trhDny, "a").mf.kc_m2, 523);
assert.strictEqual(N.poslednTrh([...trhDny].reverse(), "a").mf.kc_m2, 523); // nezávisle na pořadí
const pTrh = N.podklad(byt, { ...data, najem_trh: trhDny }, cpi, "2026-11-17");
assert.strictEqual(pTrh.varianty.find((v) => v.klic === "mf").kcM2, 523);

console.log("test_najem: OK");
