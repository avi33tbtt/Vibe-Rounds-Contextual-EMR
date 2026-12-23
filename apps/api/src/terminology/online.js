// Optional public test servers, off unless EMR_ONLINE_TERMINOLOGY=on. Only the typed search text is sent.
// Suggestions never replace the local search, so a slow or failing server cannot block entry.
const { SYSTEMS } = require('./formats');

const q = encodeURIComponent;
const clinicalTables = (j) => (Array.isArray(j?.[3]) ? j[3] : []).map((r) => ({ code: r[0], display: r[1] }));

const servers = (env) => {
  const nlm = env.EMR_NLM_URL || 'https://clinicaltables.nlm.nih.gov/api';
  const rxnav = env.EMR_RXNAV_URL || 'https://rxnav.nlm.nih.gov/REST';
  const tx = env.EMR_FHIR_TX_URL || 'https://tx.fhir.org/r4';
  return [
    { system: SYSTEMS.snomed, url: (t) => `${tx}/ValueSet/$expand?url=${q('http://snomed.info/sct?fhir_vs')}&filter=${q(t)}&count=20`,
      parse: (j) => j?.expansion?.contains || [] },
    { system: SYSTEMS.icd10cm, url: (t) => `${nlm}/icd10cm/v3/search?sf=code,name&df=code,name&maxList=20&terms=${q(t)}`, parse: clinicalTables },
    { system: SYSTEMS.loinc, url: (t) => `${nlm}/loinc_items/v3/search?df=LOINC_NUM,LONG_COMMON_NAME&maxList=20&terms=${q(t)}`, parse: clinicalTables },
    { system: SYSTEMS.rxnorm, url: (t) => `${rxnav}/drugs.json?name=${q(t)}`,
      parse: (j) => (j?.drugGroup?.conceptGroup || []).flatMap((g) => g.conceptProperties || []).map((c) => ({ code: c.rxcui, display: c.name })) }
  ];
};

const enabled = (env = process.env) => env.EMR_ONLINE_TERMINOLOGY === 'on';

async function searchOnline({ q: term, system } = {}, { env = process.env, fetchImpl = fetch, timeoutMs = 4000 } = {}) {
  const text = String(term ?? '').trim().slice(0, 100);
  if (!enabled(env)) return { enabled: false, concepts: [], failed: [] };
  if (text.length < 3) return { enabled: true, concepts: [], failed: [] };
  const wanted = servers(env).filter((s) => !system || s.system === system);
  const failed = [];
  const found = await Promise.all(wanted.map(async (s) => {
    try {
      const res = await fetchImpl(s.url(text), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const host = new URL(s.url(text)).host;
      return s.parse(await res.json()).filter((c) => c.code && c.display).slice(0, 20)
        .map((c) => ({ system: s.system, code: String(c.code), display: String(c.display), source: host, sourceKind: 'server' }));
    } catch {
      failed.push(s.system);
      return [];
    }
  }));
  return { enabled: true, concepts: found.flat(), failed };
}

module.exports = { searchOnline, enabled };
