/* Monte Carlo model of yearly cyber and DPDP loss. All money is in crore rupees.
   Runs in the browser or in Node. PUBLISHED values name their source. JUDGEMENT values are starting points to be replaced. */
(function (root) {
  const USD = 92.85 / 1e7; // crore rupees per US dollar, the rate used in the platform plan
  // PUBLISHED: yearly chance of a significant incident, Cyentia IRIS 2025, figure 8. "Other" is the overall figure.
  const SECTORS = { finance: ['Banking and finance', .068], health: ['Healthcare', .091], it: ['Information technology', .084], retail: ['Retail and e-commerce', .073], manufacturing: ['Manufacturing', .112], public: ['Public sector', .109], utilities: ['Utilities', .045], other: ['Other', .093] };
  // PUBLISHED: median and 95th percentile loss per incident by turnover, Cyentia IRIS 2025, table 1.
  const TIERS = [[1e8, 357e3, 9.1e6], [1e9, 466.7e3, 12.3e6], [1e10, 1.8e6, 61.8e6], [Infinity, 2.2e6, 266.2e6]];
  // PUBLISHED: MSME limits in crore rupees, S.O. 1364(E) of 21 March 2025, in force from 1 April 2025. Name, highest investment, highest turnover.
  // An enterprise must be inside both limits. The class is shown to the user; only turnover changes the loss.
  const MSME = { micro: ['Micro enterprise', 2.5, 10], small: ['Small enterprise', 25, 100], medium: ['Medium enterprise', 125, 500] };
  const sizeOf = (turnover, investment) => Object.keys(MSME).find(k => (investment || 0) <= MSME[k][1] && turnover <= MSME[k][2]) || 'large';
  // share: JUDGEMENT, except suppliers at 15% (IBM 2026, India). size: loss against an average incident, JUDGEMENT.
  const EVENTS = {
    ransom: { name: 'Ransomware', share: .30, size: 1.3 },
    theft: { name: 'Data theft or leak', share: .32, size: 1 },
    supplier: { name: 'Breach at a supplier', share: .15, size: .8 },
    insider: { name: 'Staff error or misuse', share: .15, size: .3 },
    ai: { name: 'AI system or shadow AI', share: .08, size: 1.07 }, // PUBLISHED: shadow AI adds Rs 1.79 crore to a Rs 25.5 crore breach (IBM 2026)
    duty: { name: 'DPDP duty missed, no breach', rate: .05 }        // JUDGEMENT: complaints or inquiries that find a fault, in a year
  };
  // f: cut in how often, s: cut in how much, at full strength. JUDGEMENT, except detect.s (IBM 2026: Rs 21.3 against 31.6 crore).
  const CONTROLS = {
    patch: { name: 'Fast patching of exploited flaws', f: { ransom: .35, theft: .35, supplier: .1, ai: .2 } },
    access: { name: 'Strong sign-in and access limits', f: { ransom: .35, theft: .35, insider: .25, ai: .1 } },
    backup: { name: 'Tested backups and response plan', s: { ransom: .45, theft: .1, supplier: .1, ai: .1 } },
    detect: { name: 'Detection and breach notice in 72 hours', s: { ransom: .33, theft: .33, supplier: .15, insider: .2, ai: .33 }, late: .9 },
    data: { name: 'Data inventory, minimum data and deletion', f: { insider: .2, duty: .25 }, s: { theft: .3, supplier: .3, insider: .3, ai: .2 }, records: .5 },
    consent: { name: 'Consent, notices and rights requests', f: { duty: .7 } },
    vendor: { name: 'Supplier contracts and checks', f: { supplier: .4, duty: .1 } },
    aigov: { name: 'AI governance', f: { ai: .5, duty: .1 } }
  };
  // DPDP Act 2023, the Schedule. Highest penalty in crore rupees.
  const CAP = { safeguards: 250, notice: 200, children: 200, sdf: 150, other: 50 };
  const START = Date.UTC(2027, 4, 13), YEAR = 365.25 * 864e5;
  const DEFAULTS = { sector: 'finance', turnover: 500, investment: 0, people: 1000000, children: false, sdf: false, period: 'next', liveWeight: .3, board: .15, share: .003, controls: { patch: .5, access: .5, backup: .5, detect: .5, data: .5, consent: .5, vendor: .5, aigov: .5 } };

  // Turns feed trends into factors: (now / before) to the power of the chosen weight. Each ratio is held between 1/3 and 3.
  function live(d, w) {
    const ratio = (a, b) => Math.min(3, Math.max(1 / 3, (a + 1) / (b + 1))), now = new Date(d.updated), q = d.flaws.periods.quarter, l = d.leaks.periods.quarter, r = d.reviewed.ransomware, g = d.ransomware.periods.week;
    const yrs = x => (now - new Date(x.d)) / 864e5 / 365, a = d.flaws.ai.filter(x => yrs(x) < 1).length, b = d.flaws.ai.filter(x => yrs(x) >= 1 && yrs(x) < 2).length;
    const s = { claims: { name: 'Ransomware claims, month', now: r.total, was: r.previous, hits: ['ransom'] }, posts: { name: 'Ransomware posts, week', now: g[0], was: g[1], hits: ['ransom'], part: .5 },
      flaws: { name: 'Exploited flaws, quarter', now: q[0], was: q[1], hits: ['ransom', 'theft', 'supplier'] }, leaks: { name: 'Data leaks, quarter', now: l[0], was: l[1], hits: ['theft', 'supplier'] }, ai: { name: 'Exploited flaws in AI products, year', now: a, was: b, hits: ['ai'] } };
    const f = Object.fromEntries(Object.keys(EVENTS).map(k => [k, 1]));
    for (const x of Object.values(s)) { x.factor = Math.pow(ratio(x.now, x.was), w * (x.part || 1)); x.hits.forEach(k => f[k] *= x.factor) }
    return { signals: s, factors: f };
  }

  // Random numbers fixed by year, event type and place, so two runs differ only where the inputs differ.
  function stream(a, b, c) { let h = Math.imul(a + 1, 0x9E3779B1) ^ Math.imul(b + 1, 0x85EBCA77) ^ Math.imul(c + 1, 0xC2B2AE3D); h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D); h ^= h >>> 12; return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
  const normal = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const poisson = (l, u) => { let p = Math.exp(-l), c = p, k = 0; while (u > c && k < 60) { p *= l / ++k; c += p } return k };
  const sigma = (m, p95) => Math.log(p95 / m) / 1.6448536;

  function setup(i, factors) {
    const usd = i.turnover / USD, t = TIERS.find(x => usd < x[0]), lam = -Math.log(1 - (i.chance ?? SECTORS[i.sector][1]));
    // JUDGEMENT: below Rs 100 crore turnover the typical loss falls with the square root of turnover.
    const small = Math.min(1, Math.sqrt(i.turnover / 100)), rate = {}, scale = {};
    for (const [k, e] of Object.entries(EVENTS)) {
      let f = 1, s = 1;
      // Published rates describe an average organisation, taken here as "partly in place".
      for (const [c, x] of Object.entries(CONTROLS)) { const m = i.controls[c]; if (x.f?.[k]) f *= (1 - x.f[k] * m) / (1 - x.f[k] / 2); if (x.s?.[k]) s *= (1 - x.s[k] * m) / (1 - x.s[k] / 2) }
      rate[k] = (e.rate ?? lam * e.share) * f * (factors?.[k] ?? 1); scale[k] = (e.size ?? 1) * s;
    }
    return { rate, scale, median: t[1] * USD * small, sig: sigma(t[1], t[2]), late: .4 * (1 - CONTROLS.detect.late * i.controls.detect), people: i.people * (1 - CONTROLS.data.records * i.controls.data) };
  }

  function run(i, factors, years = 40000, opt = {}) {
    const m = setup(i, factors), keys = Object.keys(EVENTS), total = new Float64Array(years), by = Object.fromEntries(keys.map(k => [k, 0])), now = opt.now ?? Date.now();
    const lawFrom = i.period === 'full' ? 0 : Math.min(1, Math.max(0, (START - now) / YEAR));
    // JUDGEMENT: more people affected makes action by the Board more likely and the penalty larger.
    const gravity = Math.pow(Math.max(1, m.people) / 1e6, .15), act = Math.min(.95, i.board * gravity), shareSig = sigma(.003, .04);
    const fine = (r, cap) => Math.min(cap, i.turnover * i.share * gravity * Math.exp(shareSig * normal(r)));
    let penalties = 0, fined = 0, hit = 0;
    for (let y = 0; y < years; y++) {
      let sum = 0, pen = 0, any = 0;
      for (let k = 0; k < keys.length; k++) {
        const key = keys[k], n = poisson(m.rate[key], stream(y, k, 99)());
        for (let e = 0; e < n; e++) {
          const r = stream(y, k, e), when = r(), z = normal(r); any = 1;
          let loss, p = 0; const inForce = when >= lawFrom, u = r(), v = r(), late = r(), kids = r(), big = r();
          if (key === 'duty') {
            loss = .25 * Math.exp(sigma(.25, 3) * z); // JUDGEMENT: Rs 25 lakh typical cost to answer and put right, Rs 3 crore at the 95th percentile
            if (inForce && u < act) p = i.children && kids < .4 ? fine(r, CAP.children) : i.sdf && big < .4 ? fine(r, CAP.sdf) : fine(r, CAP.other);
          } else {
            loss = m.median * m.scale[key] * Math.exp(m.sig * z); if (!opt.noCap) loss = Math.min(loss, 1.2 * i.turnover); // PUBLISHED: 95th percentile loss is 117% of turnover (IRIS 2025)
            const personal = key === 'theft' || v < .6; // JUDGEMENT: six in ten other incidents involve personal data
            if (inForce && personal && u < act) { p = fine(r, CAP.safeguards); if (late < m.late) p += fine(r, CAP.notice) }
          }
          if (opt.noPenalty) p = 0;
          sum += loss + p; pen += p; by[key] += loss + p;
        }
      }
      total[y] = sum; penalties += pen; fined += pen > 0; hit += any;
    }
    const s = total.slice().sort(), q = p => s[Math.min(years - 1, Math.floor(p * years))], mean = total.reduce((a, b) => a + b, 0) / years;
    for (const k of keys) by[k] /= years;
    return { mean, q, sorted: s, by, penalties: penalties / years, fined: fined / years, hit: hit / years, setup: m, lawFrom };
  }
  // What each control saves in an average year if it moves from its present level to full strength.
  function gains(i, factors, years, opt) { const base = run(i, factors, years, opt); return Object.keys(CONTROLS).filter(c => i.controls[c] < 1).map(c => { const r = run({ ...i, controls: { ...i.controls, [c]: 1 } }, factors, years, opt); return { c, saves: base.mean - r.mean, tail: base.q(.95) - r.q(.95) } }).sort((a, b) => b.saves - a.saves) }
  const api = { MSME, sizeOf, SECTORS, TIERS, EVENTS, CONTROLS, CAP, DEFAULTS, USD, live, run, gains, setup };
  if (typeof module !== 'undefined') module.exports = api; else root.Model = api;
})(typeof self !== 'undefined' ? self : this);
