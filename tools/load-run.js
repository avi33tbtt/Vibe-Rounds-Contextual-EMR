// Adds synthetic patients from many callers at once, then checks every accepted one can be found.
// Usage: EMR_URL=http://127.0.0.1:3000 EMR_USER=demo-doctor EMR_PASSWORD=... node tools/load-run.js [patients] [callers]
// Run only against a demo database: the patients stay in it.
const { EMR_URL = 'http://127.0.0.1:3000', EMR_USER, EMR_PASSWORD } = process.env;
const total = Number(process.argv[2]) || 500;
const callers = Number(process.argv[3]) || 20;

async function main() {
  const json = { 'Content-Type': 'application/json' };
  const login = await fetch(`${EMR_URL}/api/auth/login`, { method: 'POST', headers: json, body: JSON.stringify({ username: EMR_USER, password: EMR_PASSWORD }) });
  if (!login.ok) throw new Error('sign-in failed');
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const run = Date.now().toString(36);
  const times = [];
  const added = [];
  let next = 0;
  let failed = 0;
  async function caller() {
    while (next < total) {
      const n = next++;
      const start = performance.now();
      try {
        const res = await fetch(`${EMR_URL}/api/patients`, {
          method: 'POST', headers: { ...json, cookie }, signal: AbortSignal.timeout(20000),
          body: JSON.stringify({ name: `Load ${run} ${n}`, gender: 'unknown', age: 30, confirmNew: true })
        });
        if (res.status === 201) added.push((await res.json()).patient.id);
        else failed += 1;
      } catch { failed += 1; }
      times.push(performance.now() - start);
    }
  }
  const began = performance.now();
  await Promise.all(Array.from({ length: callers }, caller));
  const seconds = (performance.now() - began) / 1000;
  let lost = 0;
  for (const id of added) if (!(await fetch(`${EMR_URL}/api/patients/${id}`, { headers: { cookie } })).ok) lost += 1;
  times.sort((a, b) => a - b);
  const at = (p) => Math.round(times[Math.floor((times.length - 1) * p)]);
  console.log(`${total} saves by ${callers} callers in ${seconds.toFixed(1)} s: ${added.length} accepted, ${failed} failed, ${lost} lost`);
  console.log(`save time ms: median ${at(0.5)}, 95th ${at(0.95)}, slowest ${at(1)}`);
  if (lost) process.exitCode = 1;
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; });
