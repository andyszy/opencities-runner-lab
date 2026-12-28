// ROOT=checkout OUT=folder node live.mjs geisenfeld/w1 geisenfeld/w2 valdivia: each building from three sides on the live site.
const root = process.env.ROOT, out = process.env.OUT, site = process.env.SITE ?? "https://opencities.dev";
const { pictures } = await import(`${root}/site/scripts/still.mjs`), places = new Map();
for (const spot of process.argv.slice(2)) { const [place, id] = spot.split("/"); places.set(place, [...(places.get(place) ?? []), ...(id ? [{ id, name: id }] : [])]); }
for (const [place, landmarks] of places) {
  const got = await pictures(site, place, landmarks, `${out}/${place}`, { around: true, minutes: 30 });
  console.log(place, JSON.stringify(got, null, 1));
  if ((got.made ?? got).some?.((g) => g.problem)) process.exitCode = 1;
}
