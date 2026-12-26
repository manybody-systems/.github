// Addresses and the follow-up token live only in this page's memory and in the
// request body. Keep them out of URLs, browser storage, analytics and the console.

const COPY = {
  invalid: 'Enter a valid email address.',
  pending: 'Joining…',
  joined: 'You’re on the list. We’ll email you when a spot opens.',
  failed: 'We couldn’t confirm your signup. Please try again.',
  limited: 'Too many attempts. Please try again in a few minutes.',
  answersPending: 'Sending…',
  answersEmpty: 'Add at least one answer.',
  answersSaved: 'Thanks. We saved your answers.',
  answersFailed: 'We couldn’t save your answers. Please try again.',
};
const TIMEOUT_MS = 10_000;

const $ = (id) => document.getElementById(id);
const signup = $('signup');
const email = $('email');
const signupStatus = $('signup-status');
const followup = $('followup');
const followupStatus = $('followup-status');
let followupToken;

/** Resolves to 'ok', 'invalid', 'limited' or 'failed'. Only a confirmed save is 'ok'. */
async function post(path, body) {
  try {
    const { waitlistEndpoint } = signup.dataset;
    if (!waitlistEndpoint) return { result: 'failed' };
    const response = await fetch(new URL(path, waitlistEndpoint), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 429) return { result: 'limited' };
    const reply = await response.json();
    if (reply.code === 'invalid_email') return { result: 'invalid' };
    return { ...reply, result: response.ok && reply.status === 'ok' ? 'ok' : 'failed' };
  } catch {
    return { result: 'failed' };
  }
}

/** Shows and announces a pending label and ignores repeat submits. The button keeps focus. */
async function whilePending(form, status, label, work) {
  const button = form.querySelector('button');
  if (button.ariaDisabled === 'true') return;
  const idle = button.textContent;
  button.ariaDisabled = 'true';
  button.textContent = status.textContent = label;
  status.classList.add('pending');
  try {
    await work();
  } finally {
    status.classList.remove('pending');
    button.ariaDisabled = null;
    button.textContent = idle;
  }
}

function showInvalid() {
  signupStatus.textContent = COPY.invalid;
  email.ariaInvalid = 'true';
  email.focus();
}

email.addEventListener('input', () => {
  if (email.ariaInvalid !== 'true') return;
  email.ariaInvalid = null;
  signupStatus.textContent = '';
});

signup.addEventListener('submit', (event) => {
  event.preventDefault();
  whilePending(signup, signupStatus, COPY.pending, async () => {
    const address = email.value.trim();
    // The browser accepts name@host. The waitlist needs a full domain.
    if (!email.validity.valid || !/@.+\../.test(address)) return showInvalid();

    const { result, followup_token } = await post('/v1/waitlist/signup', { email: address });
    if (result === 'invalid') return showInvalid();
    if (result !== 'ok') {
      signupStatus.textContent = COPY[result];
      return;
    }

    email.value = '';
    signup.hidden = true;
    signupStatus.textContent = COPY.joined;
    $('waitlist').classList.add('joined');
    followupToken = followup_token;
    followup.hidden = followupStatus.hidden = !followupToken;
    (followupToken ? $('followup-title') : signupStatus).focus();
  });
});

followup.addEventListener('submit', (event) => {
  event.preventDefault();
  whilePending(followup, followupStatus, COPY.answersPending, async () => {
    const answers = {};
    for (const input of followup.querySelectorAll('[data-answer]')) {
      if (input.value.trim()) answers[input.dataset.answer] = input.value.trim();
    }
    if (!Object.keys(answers).length) {
      followupStatus.textContent = COPY.answersEmpty;
      return;
    }

    const { result } = await post('/v1/waitlist/followup', { followup_token: followupToken, ...answers });
    if (result !== 'ok') {
      followupStatus.textContent = result === 'limited' ? COPY.limited : COPY.answersFailed;
      return;
    }
    followupToken = undefined;
    followup.hidden = true;
    followupStatus.textContent = COPY.answersSaved;
    followupStatus.focus();
  });
});
