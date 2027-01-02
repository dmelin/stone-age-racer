const seconds = value => value.toFixed(2) + ' s';
const columns = [
  ['racer', 'Racer'],
  ['totalTime', 'Total time', seconds],
  ['roadkills', 'Roadkills'],
  ['longestAirTime', 'Longest air time', seconds],
  ['longestDrift', 'Longest drift', seconds],
  ['dinosaurCollisions', 'Dinosaur collisions'],
  ['punts', 'Total punts'],
  ['offroadTime', 'Total time off-road', seconds],
  ['rockCollisions', 'Rock collisions']
];

export function makeRaceResults(setupButton) {
  const panel = document.getElementById('race-results');
  const closer = document.getElementById('close-results');
  const headings = panel.querySelector('thead tr');
  const body = panel.querySelector('tbody');
  let rows = [];
  let sortKey = 'totalTime';
  let ascending = true;

  const headers = columns.map(([key, title]) => {
    const header = document.createElement('th');
    header.scope = 'col';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = title;
    button.addEventListener('click', () => {
      ascending = sortKey === key ? !ascending : key === 'racer' || key === 'totalTime';
      sortKey = key;
      render();
    });
    header.append(button);
    headings.append(header);
    return [key, header];
  });

  function render() {
    for (const [key, header] of headers) {
      if (key === sortKey) header.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
      else header.removeAttribute('aria-sort');
    }
    const sorted = rows.slice().sort((a, b) => {
      const first = a[sortKey], second = b[sortKey];
      const order = sortKey === 'racer' ? first.localeCompare(second) : first - second;
      return (ascending ? order : -order) || a.totalTime - b.totalTime;
    });
    body.replaceChildren(...sorted.map(row => row.element));
  }

  function open() {
    panel.hidden = false;
    closer.focus();
  }

  function close() {
    if (panel.hidden) return false;
    panel.hidden = true;
    setupButton.focus();
    return true;
  }

  closer.addEventListener('click', close);
  return {
    get open() { return !panel.hidden; },
    close,
    clear() {
      panel.hidden = true;
      rows = [];
      body.replaceChildren();
    },
    show(standings, player) {
      rows = standings.map(({ driver, racer, finishedAt, color }) => {
        const data = { racer, totalTime: finishedAt, ...driver.raceStats.totals };
        const element = document.createElement('tr');
        const name = document.createElement('th');
        name.scope = 'row';
        name.textContent = racer + (driver === player ? ' (you)' : '');
        name.style.setProperty('--race-color', color);
        element.append(name);
        for (const [key, , format] of columns.slice(1)) {
          element.insertCell().textContent = format ? format(data[key]) : data[key];
        }
        return { ...data, element };
      });
      sortKey = 'totalTime';
      ascending = true;
      render();
      if (panel.hidden) open();
    }
  };
}
