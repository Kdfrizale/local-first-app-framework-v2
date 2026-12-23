// Open Library's subjects are a long, mixed bag ("Fiction", "nyt:best_sellers",
// "Wizards", "Accessible book"). This turns them into a few shelf-friendly genres.

const NOISE = /nyt:|open library|accessible book|protected daisy|in library|large type|reading level|award|best ?sellers?|overdrive|internet archive/i;

const GENRES = [
  ['Science fiction', /science fiction|sci-fi|dystopia|space opera|time travel/i],
  ['Fantasy', /\bfantasy\b|\bmagic\b|wizards|dragons/i],
  ['Mystery', /myster(y|ies)|detective|crime fiction/i],
  ['Thriller', /thriller|suspense|espionage|spy stories/i],
  ['Romance', /\bromance\b|love stories/i],
  ['Horror', /horror|ghost stories|vampires/i],
  ['Historical fiction', /historical fiction|fiction, historical/i],
  ['Young adult', /young adult/i],
  ['Children’s', /juvenile|children['’]?s/i],
  ['Comics', /graphic novel|comic books|comics|manga/i],
  ['Poetry', /poetry|\bpoems\b/i],
  ['Biography', /biograph|memoir/i],
  ['History', /^history\b|\bhistory$|, history\b|history of|world war/i],
  ['Computers', /computer|programming|software|algorithm/i],
  ['Science', /^science$|popular science|physics|biology|chemistry|astronomy|evolution/i],
  ['Mathematics', /mathematics|algebra|geometry|calculus/i],
  ['Business', /business|management|economics|finance|marketing|leadership/i],
  ['Self-help', /self[- ]help|personal development|conduct of life|success/i],
  ['Psychology', /psychology/i],
  ['Philosophy', /philosophy|\bethics\b/i],
  ['Religion', /religion|christian|buddhis|islam|judaism|spiritual/i],
  ['Cooking', /cooking|cookery|recipes/i],
  ['Health', /health|medicine|fitness|nutrition/i],
  ['Travel', /\btravel\b/i],
  ['Art', /^art\b|painting|photography/i],
  ['Politics', /politic|government/i],
];
const FICTION = /(?<!non[- ]?)\bfiction\b/i;

/** Up to three genres, the ones most subjects point to; "Fiction" fills a gap. */
export function genresFrom(subjects = []) {
  const useful = subjects.filter((s) => typeof s === 'string' && !NOISE.test(s));
  const scored = GENRES
    .map(([name, pattern], order) => ({ name, order, hits: useful.filter((s) => pattern.test(s)).length }))
    .filter((g) => g.hits)
    .sort((a, b) => b.hits - a.hits || a.order - b.order)
    .slice(0, 3)
    .map((g) => g.name);
  if (scored.length < 3 && useful.some((s) => FICTION.test(s))) scored.push('Fiction');
  return scored;
}
