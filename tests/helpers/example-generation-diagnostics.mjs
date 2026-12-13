export async function traceExampleGeneration(page) {
  const pending = new Map(), errors = [], failures = [];
  const path = url => new URL(url).pathname;
  page.on('request', request => pending.set(request, path(request.url())));
  page.on('requestfinished', request => pending.delete(request));
  page.on('requestfailed', request => {
    pending.delete(request);
    failures.push({ path: path(request.url()), error: request.failure()?.errorText });
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.evaluateOnNewDocument(() => {
    window.exampleGenerationSteps = [];
    const record = (event = 'render') => {
      const state = {
        event,
        briefFilled: Boolean(document.querySelector('#f-name')?.value),
        progress: document.querySelector('.plan .prog .t')?.textContent,
        cue: document.querySelector('.demohint')?.textContent,
        heading: document.querySelector('.plan .planhead h2')?.textContent,
        notices: [...document.querySelectorAll('[role=alert], .plan [role=status]')].map(node => node.textContent.slice(0, 200)),
        sourceResults: Boolean(document.querySelector('.sp-results')),
      };
      const steps = window.exampleGenerationSteps;
      if (JSON.stringify(steps.at(-1)) !== JSON.stringify(state)) {
        steps.push(state);
        if (steps.length > 30) steps.shift();
      }
    };
    new MutationObserver(() => record()).observe(document, { subtree: true, childList: true, characterData: true });
    document.addEventListener('click', event => {
      if (event.target instanceof Element && event.target.closest('.demofill')) record('fill click');
    }, true);
  });
  return async (selector, options) => {
    try {
      await page.waitForSelector(selector, options);
    } catch (error) {
      const steps = await page.evaluate(() => window.exampleGenerationSteps).catch(() => null);
      throw new Error(`${error.message}\nExample generation diagnostics: ${JSON.stringify({ steps, errors, failures: failures.slice(-15), pending: [...pending.values()].slice(0, 15) })}`, { cause: error });
    }
  };
}
