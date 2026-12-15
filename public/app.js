'use strict';

const fetchForm = document.getElementById('fetch-form');
const fetchButton = document.getElementById('fetch-button');
const fetchStatus = document.getElementById('fetch-status');
const fetchResults = document.getElementById('fetch-results');
const latestStatus = document.getElementById('latest-status');
const latestResult = document.getElementById('latest-result');

function setStatus(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle('error', isError);
}

function pictureFigure(picture) {
  const figure = document.createElement('figure');
  const img = document.createElement('img');
  img.src = picture.imageUrl;
  img.alt = `${picture.animal} picture #${picture.id}`;
  const caption = document.createElement('figcaption');
  caption.textContent = `#${picture.id} · ${picture.animal} · ${new Date(
    picture.createdAt,
  ).toLocaleString()}`;
  figure.append(img, caption);
  return figure;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

fetchForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const animal = document.getElementById('animal').value;
  const count = Number(document.getElementById('count').value);

  fetchButton.disabled = true;
  setStatus(fetchStatus, `Fetching ${count} ${animal} picture(s)…`);
  fetchResults.replaceChildren();

  try {
    const response = await fetch('/api/pictures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ animal, count }),
    });
    const body = await readJson(response);

    if (!response.ok) {
      setStatus(fetchStatus, body.error ?? `Request failed (HTTP ${response.status})`, true);
      return;
    }

    fetchResults.replaceChildren(...body.pictures.map(pictureFigure));
    const failed = body.errors?.length ?? 0;
    setStatus(
      fetchStatus,
      `Saved ${body.pictures.length} ${animal} picture(s).` +
        (failed ? ` ${failed} download(s) failed.` : ''),
      failed > 0,
    );
  } catch {
    setStatus(fetchStatus, 'Network error: is the server running?', true);
  } finally {
    fetchButton.disabled = false;
  }
});

document.querySelectorAll('[data-latest]').forEach((button) => {
  button.addEventListener('click', async () => {
    const animal = button.dataset.latest;
    setStatus(latestStatus, `Loading latest ${animal}…`);
    latestResult.replaceChildren();

    try {
      const response = await fetch(`/api/pictures/${animal}/latest`);
      const body = await readJson(response);

      if (response.status === 404) {
        setStatus(latestStatus, `No ${animal} picture saved yet.`);
        return;
      }
      if (!response.ok) {
        setStatus(latestStatus, body.error ?? `Request failed (HTTP ${response.status})`, true);
        return;
      }

      latestResult.replaceChildren(pictureFigure(body));
      setStatus(latestStatus, `Latest ${animal} picture:`);
    } catch {
      setStatus(latestStatus, 'Network error: is the server running?', true);
    }
  });
});
