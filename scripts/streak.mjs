// Gera img/streak.svg com as contribuições do GitHub (streak semanal).
// Uso: GITHUB_TOKEN=... node scripts/streak.mjs
import { writeFile } from "node:fs/promises";

const LOGIN = "RyanFurt12";
const OUTPUT = new URL("../img/streak.svg", import.meta.url);

async function query(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await res.json();
  if (!res.ok || body.errors) {
    throw new Error(`GitHub API ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
  }
  return body.data.user;
}

const { contributionsCollection } = await query(
  "query($login: String!) { user(login: $login) { contributionsCollection { contributionYears } } }",
  { login: LOGIN },
);

const years = await Promise.all(
  contributionsCollection.contributionYears.map((year) =>
    query(
      `query($login: String!, $from: DateTime!, $to: DateTime!) {
        user(login: $login) {
          contributionsCollection(from: $from, to: $to) {
            contributionCalendar { weeks { contributionDays { date contributionCount } } }
          }
        }
      }`,
      { login: LOGIN, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` },
    ),
  ),
);

const today = new Date().toISOString().slice(0, 10);
const days = years
  .flatMap((y) => y.contributionsCollection.contributionCalendar.weeks)
  .flatMap((w) => w.contributionDays)
  .filter((d) => d.date <= today)
  .sort((a, b) => a.date.localeCompare(b.date));

const total = days.reduce((sum, d) => sum + d.contributionCount, 0);
const first = days.find((d) => d.contributionCount > 0)?.date ?? today;

// Semanas começam no domingo, como no calendário do GitHub
const weekStart = (date) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
};
const weeks = new Map();
for (const d of days) {
  const key = weekStart(d.date);
  weeks.set(key, (weeks.get(key) ?? 0) + d.contributionCount);
}

const thisWeek = weekStart(today);
const empty = { length: 0, start: thisWeek, end: thisWeek };
let current = empty;
let longest = empty;
for (const [week, count] of weeks) {
  if (count > 0) {
    current = { length: current.length + 1, start: current.length ? current.start : week, end: week };
    if (current.length > longest.length) longest = current;
  } else if (week !== thisWeek) {
    // A semana atual ainda pode receber contribuições, então não zera o streak
    current = empty;
  }
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const format = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${y === Number(today.slice(0, 4)) ? "" : ` ${y}`}`;
};
const range = (s) => (s.start === s.end ? format(s.start) : `${format(s.start)} - ${format(s.end)}`);
const number = (n) => n.toLocaleString("pt-BR");

const side = (x, value, label, dates) => `
  <text x="${x}" y="80" font-size="28" font-weight="700" fill="#ffa726">${value}</text>
  <text x="${x}" y="116" font-size="14" fill="#ffd95b">${label}</text>
  <text x="${x}" y="146" font-size="12" fill="#ffd95b">${dates}</text>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="195" viewBox="0 0 500 195" role="img" aria-labelledby="title" font-family="'Segoe UI', Ubuntu, sans-serif" text-anchor="middle">
  <title id="title">${number(total)} contribuições; streak atual de ${current.length} semanas; maior streak de ${longest.length} semanas</title>
  <rect x=".5" y=".5" width="499" height="194" rx="20" fill="#000" stroke="#ffa726"/>
  <path d="M167 28v142M333 28v142" stroke="#ffa726"/>${side(83.5, number(total), "Total de contribuições", `${format(first)} - hoje`)}
  <circle cx="250" cy="71" r="40" fill="none" stroke="#ffa726" stroke-width="5"/>
  <circle cx="250" cy="31" r="16" fill="#000"/>
  <path transform="translate(238 17)" fill="#ff530e" d="M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z"/>
  <text x="250" y="81" font-size="28" font-weight="700" fill="#ffd95b">${number(current.length)}</text>
  <text x="250" y="140" font-size="14" font-weight="700" fill="#ffa726">Semanas seguidas</text>
  <text x="250" y="164" font-size="12" fill="#ffd95b">${range(current)}</text>${side(416.5, number(longest.length), "Maior streak semanal", range(longest))}
</svg>
`;

await writeFile(OUTPUT, svg);
console.log({ total, first, current, longest });
