/*
 * HAP HD Fresh Asset Portal - entry module.
 * Boots the backend (Supabase or demo), handles authentication, then routes
 * hash URLs to the page modules.
 */
import { SupabaseBackend } from './js/supabase-backend.mjs';
import { DemoBackend } from './js/demo-backend.mjs';
import { translateError, BackendError } from './js/errors.mjs';
import { probeProject } from './js/diagnostics.mjs';
import { ALL_ROLES, isAdminRole, roleLabel, esc } from './js/util.mjs';
import { toast } from './js/ui.mjs';
import { MENU, PAGE_TITLES } from './js/constants.mjs';
import * as reports from './js/pages/reports.mjs';
import * as operations from './js/pages/operations.mjs';
import * as admin from './js/pages/admin.mjs';

const ROUTES = {
  overview: reports.renderOverview,
  balance: reports.renderBalance,
  details: reports.renderDetails,
  capacity: reports.renderCapacity,
  assets: reports.renderAssets,
  negative: reports.renderNegative,
  risk: reports.renderRisk,
  reports: reports.renderReports,
  performance: reports.renderPerformance,
  stock: operations.renderStock,
  requests: operations.renderRequests,
  approvals: operations.renderApprovals,
  allocation: operations.renderAllocation,
  dispatch: operations.renderDispatch,
  stockcompare: operations.renderStockCompare,
  users: admin.renderUsers,
  upload: admin.renderUpload,
  audit: admin.renderAudit
};

const $ = (id) => document.getElementById(id);
const state = {
  config: window.HAP_CONFIG || {},
  backend: null,
  me: null,
  demo: false,
  routeToken: 0,
  authWired: false
};

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('hap-theme', theme); } catch { /* private mode */ }
  const button = $('theme');
  if (button) button.textContent = theme === 'dark' ? '\u263e Dark' : '\u25d0 Theme';
}

function initTheme() {
  let stored = 'light';
  try { stored = localStorage.getItem('hap-theme') || ''; } catch { /* ignore */ }
  if (!stored) stored = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  applyTheme(stored);
}

/* ------------------------------------------------------------------ */
/* Login screen                                                        */
/* ------------------------------------------------------------------ */

function showAuthView(which = 'login') {
  const views = { login: 'loginForm', forgot: 'forgotForm', reset: 'resetForm' };
  for (const [key, id] of Object.entries(views)) $(id).hidden = key !== which;
  $('login').hidden = false;
  $('app').hidden = true;
  $('app').setAttribute('aria-hidden', 'true');
  $('loginError').textContent = '';
  $('loginError').className = 'form-message error';
  $('resendConfirm').hidden = true;
  if (state.demo) {
    document.querySelectorAll('[data-demo-role]').forEach((button) => { button.disabled = false; });
  }
  if (which === 'login' && !state.demo) $('email')?.focus();
}

function loginError(message) {
  const node = $('loginError');
  node.textContent = message || '';
  node.className = 'form-message' + (message ? ' error' : '');
}

function setConnectionStatus(kind, text, title = '') {
  const node = $('connStatus');
  if (!node) return;
  node.hidden = false;
  node.className = 'conn-status is-' + kind;
  node.textContent = text;
  node.title = title;
}

async function checkConnection() {
  if (state.demo) return;
  setConnectionStatus('checking', 'Checking Supabase connection\u2026');
  const probe = await probeProject(state.config);

  if (!probe.reachable) {
    setConnectionStatus(
      'bad',
      'Supabase unreachable' + (probe.error ? ' \u2014 ' + probe.error : ''),
      'Restore the project in the Supabase dashboard or correct config.js.'
    );
    $('connHint').hidden = false;
    $('connHint').textContent = 'Check that the project is not paused or deleted, and that config.js has the current Project URL and anon key.';
    return;
  }

  const parts = ['Connected to ' + (probe.ref || 'Supabase')];
  if (probe.settings) parts.push(probe.settings.mailer_autoconfirm ? 'email confirmation off' : 'email confirmation ON');
  if (probe.tables.profiles === 'missing') parts.push('profiles table missing');

  const schemaMissing = probe.tables.profiles === 'missing' || probe.tables.hd_balances === 'missing';
  const confirmationRequired = Boolean(probe.settings && probe.settings.mailer_autoconfirm === false);
  setConnectionStatus(schemaMissing ? 'bad' : confirmationRequired ? 'warn' : 'ok', parts.join(' \u00b7 '), 'Read-only connection check');

  if (schemaMissing) {
    $('connHint').hidden = false;
    $('connHint').textContent = 'Run supabase/01_schema.sql in the Supabase SQL editor, then refresh this page.';
  } else if (confirmationRequired) {
    $('connHint').hidden = false;
    $('connHint').textContent = 'New accounts must confirm their email before the first sign-in. If the email does not arrive, confirm the user manually in Supabase \u2192 Authentication \u2192 Users.';
  }
}

function showApp() {
  $('login').hidden = true;
  $('app').hidden = false;
  $('app').setAttribute('aria-hidden', 'false');
  $('identity').textContent = state.me.email;
  $('roleLabel').textContent = roleLabel(state.me.role);
  $('topIdentity').textContent = state.me.email;
  $('topRole').textContent = roleLabel(state.me.role);
  $('today').textContent = new Date().toLocaleDateString('en-IN', { dateStyle: 'medium' });
  $('demoBanner').hidden = !state.demo;
  $('resendConfirm').hidden = true;
  $('connHint').hidden = true;
  renderNav();
}

function renderNav() {
  const isAdmin = isAdminRole(state.me?.role);
  const items = MENU.filter((item) => (item.adminOnly ? isAdmin : true) && (item.salesOnly ? !isAdmin : true));
  let lastSection = '';
  $('nav').innerHTML = items.map((item) => {
    const heading = item.section !== lastSection ? `<div class="nav-section">${esc(item.section)}</div>` : '';
    lastSection = item.section;
    return heading + `<button type="button" data-route="${esc(item.key)}">${esc(item.label)}</button>`;
  }).join('');
  $('nav').querySelectorAll('[data-route]').forEach((button) => {
    button.addEventListener('click', () => {
      if (location.hash === '#/' + button.dataset.route) route();
      else location.hash = '#/' + button.dataset.route;
      $('sidebar').classList.remove('open');
    });
  });
  markActiveRoute();
}

function markActiveRoute() {
  const key = currentRoute();
  $('nav').querySelectorAll('[data-route]').forEach((button) => {
    button.classList.toggle('active', button.dataset.route === key);
  });
}

function currentRoute() {
  const raw = location.hash.replace(/^#\/?/, '').trim();
  return ROUTES[raw] ? raw : 'overview';
}

function canAccess(key) {
  const item = MENU.find((entry) => entry.key === key);
  if (!item) return false;
  if (item.adminOnly) return isAdminRole(state.me.role);
  if (item.salesOnly) return !isAdminRole(state.me.role);
  return true;
}

/* ------------------------------------------------------------------ */
/* Routing                                                             */
/* ------------------------------------------------------------------ */

async function route() {
  if (!state.me) return;
  const key = currentRoute();
  if (!canAccess(key)) {
    $('content').innerHTML = `<div class="panel error-panel"><strong>Access denied.</strong><p>Your role cannot open this page.</p></div>`;
    return;
  }
  $('pageTitle').textContent = PAGE_TITLES[key] || key;
  markActiveRoute();
  const token = ++state.routeToken;
  $('content').innerHTML = '<div class="loading" role="status">Loading\u2026</div>';
  try {
    await ROUTES[key]({ backend: state.backend, me: state.me, config: state.config }, $('content'));
    if (token !== state.routeToken) return;
  } catch (err) {
    if (token !== state.routeToken) return;
    const error = err instanceof BackendError ? err : translateError(err);
    if (error.code === 'auth') {
      toast('Session expired. Sign in again.', 'error');
      await signOut(true);
      return;
    }
    $('content').innerHTML = `
      <div class="panel error-panel" role="alert">
        <strong>Could not load this page.</strong>
        <p>${esc(error.message)}</p>
        ${error.hint ? `<p class="hint">${esc(error.hint)}</p>` : ''}
        <button type="button" class="btn" id="retry-route">Try again</button>
      </div>`;
    $('retry-route').addEventListener('click', route);
  }
}

/* ------------------------------------------------------------------ */
/* Auth flows                                                          */
/* ------------------------------------------------------------------ */

async function enterApp(user) {
  const profile = await state.backend.profile(user.id);
  if (!profile) {
    throw new BackendError(
      'No portal profile is linked to this login. Ask your Main Admin to add your user_id to public.profiles.',
      { code: 'profile' }
    );
  }
  if (!profile.active) throw new BackendError('This profile is inactive. Contact your Main Admin.', { code: 'profile' });
  if (!ALL_ROLES.includes(profile.role)) {
    throw new BackendError(`Unsupported role "${profile.role}". Expected main_admin, additional_admin, admin or sales.`, { code: 'profile' });
  }
  state.me = { ...profile, id: profile.user_id };
  showApp();
  if (!location.hash || !ROUTES[currentRoute()]) location.hash = '#/overview';
  await route();
}

async function handleLogin(event) {
  event.preventDefault();
  const button = $('signIn');
  button.disabled = true;
  button.textContent = 'Signing in\u2026';
  loginError('');
  try {
    const user = await state.backend.signIn($('email').value.trim(), $('password').value);
    await enterApp(user);
  } catch (err) {
    const error = err instanceof BackendError ? err : translateError(err);
    loginError(error.message);
    if (error.code === 'email-unconfirmed') {
      const resend = $('resendConfirm');
      resend.hidden = false;
      resend.dataset.email = $('email').value.trim();
    } else {
      $('resendConfirm').hidden = true;
    }
  } finally {
    button.disabled = false;
    button.innerHTML = 'Sign in <span>\u2192</span>';
  }
}

async function handleForgot(event) {
  event.preventDefault();
  const button = $('resetRequestButton');
  button.disabled = true;
  try {
    await state.backend.requestPasswordReset($('resetEmail').value.trim());
    $('forgotMessage').textContent = 'If this address is registered, a reset link is on its way. Check inbox and spam.';
    $('forgotMessage').className = 'form-message success';
  } catch (err) {
    $('forgotMessage').textContent = err.message;
    $('forgotMessage').className = 'form-message error';
  } finally {
    button.disabled = false;
  }
}

async function handleResetPassword(event) {
  event.preventDefault();
  const password = $('newPassword').value;
  if (password.length < 12) {
    $('resetMessage').textContent = 'Use at least 12 characters.';
    $('resetMessage').className = 'form-message error';
    return;
  }
  const button = $('savePasswordButton');
  button.disabled = true;
  try {
    await state.backend.updatePassword(password);
    await state.backend.signOut();
    state.me = null;
    history.replaceState(null, '', location.pathname + location.search);
    showAuthView('login');
    loginError('Password updated. Sign in with your new password.');
    $('loginError').className = 'form-message success';
  } catch (err) {
    $('resetMessage').textContent = err.message;
    $('resetMessage').className = 'form-message error';
  } finally {
    button.disabled = false;
  }
}

async function signOut(silent = false) {
  try {
    await state.backend?.signOut();
  } finally {
    state.me = null;
    state.routeToken += 1;
    showAuthView('login');
    $('password').value = '';
    $('identity').textContent = '';
    $('topIdentity').textContent = '';
    if (!silent) {
      loginError('Signed out.');
      $('loginError').className = 'form-message success';
    }
  }
}

/* ------------------------------------------------------------------ */
/* Demo mode                                                           */
/* ------------------------------------------------------------------ */

function renderDemoPanel() {
  const panelNode = $('demoPanel');
  if (!state.demo) {
    panelNode.hidden = true;
    return;
  }
  panelNode.hidden = false;
  panelNode.innerHTML = `
    <div class="demo-panel">
      <strong>Choose a demo role</strong>
      <p>Sample data only. Nothing is sent to Supabase.</p>
      <div class="demo-buttons">
        ${state.backend.accounts.map((account) => `
          <button type="button" class="btn btn-ghost" data-demo-role="${esc(account.role === 'main_admin' ? 'main_admin' : account.role === 'additional_admin' ? 'additional_admin' : 'sales')}">
            ${esc(account.label)}
          </button>`).join('')}
      </div>
    </div>`;
  panelNode.querySelectorAll('[data-demo-role]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        document.querySelectorAll('[data-demo-role]').forEach((b) => { b.disabled = true; });
        await state.backend.signInAs(button.dataset.demoRole);
        const user = await state.backend.currentUser();
        await enterApp(user);
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function fatalConfig(message, hint = '') {
  loginError(message);
  $('loginError').className = 'form-message error';
  if (hint) $('loginError').textContent = message + ' ' + hint;
  $('signIn').disabled = true;
  $('email').disabled = true;
  $('password').disabled = true;
  $('forgotLink').disabled = true;
}

/* Optional replacement of the wordmark with the approved company logo. */
function applyLogo() {
  const url = state.config.logoUrl;
  if (!url) return;
  document.querySelectorAll('.logo-block').forEach((block) => {
    const fallback = block.querySelector('.logo-fallback');
    const image = document.createElement('img');
    image.className = 'original-logo';
    image.alt = 'Hatsun Agro Product';
    image.addEventListener('load', () => fallback?.setAttribute('hidden', ''));
    image.addEventListener('error', () => image.remove());
    image.src = url;
    block.appendChild(image);
  });
}

async function boot() {
  initTheme();
  applyLogo();

  const params = new URLSearchParams(location.search);
  const wantsDemo = params.get('demo') === '1';
  const hasConfig = Boolean(state.config.url && state.config.anonKey && !String(state.config.url).includes('YOUR_PROJECT'));
  state.demo = Boolean(state.config.demo) || wantsDemo || !hasConfig;

  $('loginForm').addEventListener('submit', handleLogin);
  $('forgotForm').addEventListener('submit', handleForgot);
  $('resetForm').addEventListener('submit', handleResetPassword);
  $('forgotLink').addEventListener('click', () => {
    $('resetEmail').value = $('email').value;
    showAuthView('forgot');
  });
  $('resendConfirm').addEventListener('click', async () => {
    const button = $('resendConfirm');
    const email = button.dataset.email || $('email').value.trim();
    if (!email) {
      loginError('Enter your email address first.');
      return;
    }
    button.disabled = true;
    try {
      await state.backend.resendConfirmation(email);
      loginError('Confirmation email requested for ' + email + '. Check the inbox and spam folder.');
      $('loginError').className = 'form-message success';
    } catch (err) {
      loginError(err.message);
    } finally {
      button.disabled = false;
    }
  });
  $('backToLogin').addEventListener('click', () => showAuthView('login'));
  $('resetBackToLogin').addEventListener('click', async () => {
    await state.backend?.signOut();
    showAuthView('login');
  });

  $('theme').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });
  $('hamburger').addEventListener('click', () => $('sidebar').classList.toggle('open'));
  $('logout').addEventListener('click', () => signOut());
  $('topLogout').addEventListener('click', () => signOut());
  window.addEventListener('hashchange', route);

  const recovery = location.hash.includes('type=recovery') || params.get('type') === 'recovery';
  if (recovery) showAuthView('reset');
  else showAuthView('login');

  try {
    if (state.demo) {
      state.backend = new DemoBackend();
      $('loginForm').hidden = true;
      $('loginTitle').textContent = 'Demo preview';
      $('loginSubtitle').textContent = 'This copy is not connected to Supabase. Choose a role to explore with sample data.';
      $('demoBanner').hidden = false;
      $('demoText').textContent = 'Demo mode \u00b7 sample data \u00b7 nothing is saved to Supabase';
      $('demoExit').hidden = !wantsDemo;
      $('demoExit').addEventListener('click', () => {
        location.href = location.pathname;
      });
      renderDemoPanel();
      $('forgotLink').hidden = true;
      return;
    }

    state.backend = SupabaseBackend.create(state.config, window.supabase);
    $('forgotLink').hidden = false;
    checkConnection();

    state.backend.onAuthEvent((event) => {
      if (event === 'PASSWORD_RECOVERY') showAuthView('reset');
      if (event === 'SIGNED_OUT' && state.me) signOut(true);
    });

    if (state.config.requireFreshLogin) {
      await state.backend.signOut();
      showAuthView('login');
      return;
    }

    const user = await state.backend.currentUser();
    // A recovery link creates a session; it must only show the password form.
    if (recovery) {
      showAuthView('reset');
      return;
    }
    if (user) await enterApp(user);
    else showAuthView('login');
  } catch (err) {
    const error = err instanceof BackendError ? err : translateError(err);
    fatalConfig(error.message, error.hint || 'You can still open the demo preview with ?demo=1.');
    $('demoPanel').hidden = false;
    $('demoPanel').innerHTML = `<div class="demo-panel"><strong>Preview instead</strong><p><a class="text-link" href="?demo=1">Open the demo preview</a></p></div>`;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
