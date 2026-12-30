// Prints the evidence of a report: node show.mjs <report.json>
import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync(process.argv[2]));
for (const x of r.results) for (const [k, v] of Object.entries(x.notes)) console.log(`${x.agent}/${x.name} | ${k} | ${JSON.stringify(v?.hits ?? v).slice(0, 700)}${v?.unreadable?.length ? ' UNREADABLE ' + v.unreadable : ''}`);
