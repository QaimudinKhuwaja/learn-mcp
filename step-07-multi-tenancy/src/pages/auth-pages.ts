/**
 * Minimal login page served as HTML string.
 * Workers cannot read .html files from disk, so we embed the HTML.
 */
export const LOGIN_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign In - MCP Server</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, sans-serif;
      background: #f5f5f5;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 20px;
    }
    .container {
      background: white;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      padding: 40px;
      max-width: 400px;
      width: 100%;
    }
    h1 { font-size: 24px; margin-bottom: 8px; color: #111; }
    p { color: #666; margin-bottom: 24px; }
    form { display: flex; flex-direction: column; gap: 16px; }
    label {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 14px;
      color: #333;
    }
    input {
      padding: 10px 12px;
      border: 1px solid #ddd;
      border-radius: 4px;
      font-size: 14px;
    }
    input:focus { outline: none; border-color: #0066cc; }
    button {
      background: #0066cc;
      color: white;
      border: none;
      padding: 12px;
      border-radius: 4px;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      margin-top: 8px;
    }
    button:hover { background: #0052a3; }
    .signup-link {
      text-align: center;
      margin-top: 20px;
      font-size: 14px;
      color: #666;
    }
    .signup-link a { color: #0066cc; text-decoration: none; }
    .error {
      background: #fff0f0;
      border: 1px solid #ffcccc;
      color: #cc0000;
      padding: 12px;
      border-radius: 4px;
      font-size: 14px;
      margin-bottom: 16px;
      display: none;
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>Sign In</h1>
    <p>Sign in to authorize the MCP client</p>

    <div id="error" class="error"></div>

    <form id="loginForm">
      <label>
        Email
        <input type="email" name="email" required autofocus>
      </label>

      <label>
        Password
        <input type="password" name="password" required>
      </label>

      <input type="hidden" name="callbackURL" id="callbackURL">

      <button type="submit">Sign In</button>
    </form>

    <div class="signup-link">
      Don't have an account? <a href="/auth/signup">Sign up</a>
    </div>
  </div>

  <script>
    // Preserve callback URL from query params
    const params = new URLSearchParams(window.location.search);
    const callbackURL = params.get('callbackURL') || params.get('redirect_uri') || '/auth/consent';
    document.getElementById('callbackURL').value = callbackURL;

    // Show error from query string if present
    const error = params.get('error');
    if (error) {
      const errorDiv = document.getElementById('error');
      errorDiv.textContent = decodeURIComponent(error);
      errorDiv.style.display = 'block';
    }

    // Handle form submission
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(e.target);

      try {
        const response = await fetch('/api/auth/sign-in/email', {
          method: 'POST',
          body: new URLSearchParams(formData)
        });

        const data = await response.json();
        if (data.url) {
          window.location.href = data.url;
        } else if (response.ok) {
          window.location.href = callbackURL;
        } else {
          const errorDiv = document.getElementById('error');
          errorDiv.textContent = data.error?.message || 'Sign in failed';
          errorDiv.style.display = 'block';
        }
      } catch (error) {
        const errorDiv = document.getElementById('error');
        errorDiv.textContent = 'Network error. Please try again.';
        errorDiv.style.display = 'block';
      }
    });
  </script>
</body>
</html>`;

/**
 * Minimal consent page served as HTML string.
 */
export const CONSENT_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Authorize Application</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, sans-serif;
      background: #f5f5f5;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 20px;
    }
    .container {
      background: white;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      padding: 40px;
      max-width: 500px;
      width: 100%;
    }
    h1 { font-size: 24px; margin-bottom: 8px; color: #111; }
    .client-info {
      background: #f9f9f9;
      border-radius: 6px;
      padding: 16px;
      margin: 20px 0;
    }
    .client-info dt {
      font-weight: 600;
      color: #333;
      margin-top: 12px;
    }
    .client-info dt:first-child { margin-top: 0; }
    .client-info dd {
      color: #666;
      margin-top: 4px;
      word-break: break-all;
    }
    .scopes {
      margin: 20px 0;
    }
    .scopes ul {
      list-style: none;
      margin-top: 12px;
    }
    .scopes li {
      padding: 8px 12px;
      background: #f0f7ff;
      border-radius: 4px;
      margin-bottom: 8px;
      color: #0066cc;
    }
    .actions {
      display: flex;
      gap: 12px;
      margin-top: 24px;
    }
    button {
      flex: 1;
      padding: 12px;
      border-radius: 4px;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      border: none;
    }
    .approve {
      background: #0066cc;
      color: white;
    }
    .approve:hover { background: #0052a3; }
    .deny {
      background: #f5f5f5;
      color: #333;
    }
    .deny:hover { background: #e5e5e5; }
  </style>
</head>
<body>
  <div class="container">
    <h1>Authorize Application</h1>
    <p>An application is requesting access to your account.</p>

    <dl class="client-info">
      <dt>Client</dt>
      <dd id="clientName">Loading...</dd>
      <dt>Client ID</dt>
      <dd id="clientId">Loading...</dd>
    </dl>

    <div class="scopes">
      <strong>Requested permissions:</strong>
      <ul id="scopesList">
        <li>Access your MCP server</li>
      </ul>
    </div>

    <form id="consentForm" method="POST">
      <div class="actions">
        <button type="button" class="deny" onclick="denyConsent()">Deny</button>
        <button type="submit" class="approve">Authorize</button>
      </div>
    </form>
  </div>

  <script>
    // Parse consent request from URL
    const params = new URLSearchParams(window.location.search);

    // Display client info
    const clientId = params.get('client_id') || 'Unknown';
    document.getElementById('clientId').textContent = clientId;
    document.getElementById('clientName').textContent = clientId;

    // Handle form submission
    const consentForm = document.getElementById('consentForm');
    consentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await handleConsent(true);
    });

    async function handleConsent(accept) {
      const statusDiv = document.createElement('div');
      statusDiv.style.cssText = 'margin-top:16px;padding:12px;border-radius:4px;font-size:14px;';

      try {
        statusDiv.textContent = 'Processing...';
        statusDiv.style.background = '#f0f7ff';
        statusDiv.style.color = '#0066cc';
        document.querySelector('.container').appendChild(statusDiv);

        const body = JSON.stringify({
          accept: accept,
          oauth_query: window.location.search.substring(1)
        });

        const response = await fetch('/api/auth/oauth2/consent', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          credentials: 'include',
          body: body
        });

        const responseText = await response.text();
        statusDiv.textContent = 'Status: ' + response.status;

        let data;
        try {
          data = JSON.parse(responseText);
        } catch (e) {
          statusDiv.textContent = 'Parse error. Status: ' + response.status + ', Body: ' + responseText.substring(0,100);
          statusDiv.style.background = '#fff0f0';
          statusDiv.style.color = '#cc0000';
          return;
        }

        if (data.url) {
          statusDiv.textContent = 'Redirecting...';
          window.location.href = data.url;
        } else {
          statusDiv.textContent = 'No URL. Response: ' + JSON.stringify(data).substring(0,100);
          statusDiv.style.background = '#fff0f0';
          statusDiv.style.color = '#cc0000';
        }
      } catch (error) {
        statusDiv.textContent = 'Error: ' + error.message;
        statusDiv.style.background = '#fff0f0';
        statusDiv.style.color = '#cc0000';
      }
    }

    function denyConsent() {
      handleConsent(false);
    }
  </script>
</body>
</html>`;

/**
 * Signup page served as HTML string.
 */
export const SIGNUP_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign Up - MCP Server</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, sans-serif;
      background: #f5f5f5;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 20px;
    }
    .container {
      background: white;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      padding: 40px;
      max-width: 400px;
      width: 100%;
    }
    h1 { font-size: 24px; margin-bottom: 8px; color: #111; }
    p { color: #666; margin-bottom: 24px; }
    form { display: flex; flex-direction: column; gap: 16px; }
    label {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 14px;
      color: #333;
    }
    input {
      padding: 10px 12px;
      border: 1px solid #ddd;
      border-radius: 4px;
      font-size: 14px;
    }
    input:focus { outline: none; border-color: #0066cc; }
    button {
      background: #0066cc;
      color: white;
      border: none;
      padding: 12px;
      border-radius: 4px;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      margin-top: 8px;
    }
    button:hover { background: #0052a3; }
    .login-link {
      text-align: center;
      margin-top: 20px;
      font-size: 14px;
      color: #666;
    }
    .login-link a { color: #0066cc; text-decoration: none; }
    .error {
      background: #fff0f0;
      border: 1px solid #ffcccc;
      color: #cc0000;
      padding: 12px;
      border-radius: 4px;
      font-size: 14px;
      margin-bottom: 16px;
      display: none;
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>Sign Up</h1>
    <p>Create an account to get started</p>

    <div id="error" class="error"></div>

    <form id="signupForm" action="/api/auth/sign-up/email" method="POST">
      <label>
        Name
        <input type="text" name="name" required autofocus>
      </label>

      <label>
        Email
        <input type="email" name="email" required>
      </label>

      <label>
        Password
        <input type="password" name="password" required minlength="8">
      </label>

      <input type="hidden" name="callbackURL" value="/auth/login">

      <button type="submit">Sign Up</button>
    </form>

    <div class="login-link">
      Already have an account? <a href="/auth/login">Sign in</a>
    </div>
  </div>

  <script>
    const params = new URLSearchParams(window.location.search);
    const error = params.get('error');
    if (error) {
      const errorDiv = document.getElementById('error');
      errorDiv.textContent = decodeURIComponent(error);
      errorDiv.style.display = 'block';
    }
  </script>
</body>
</html>`;

/**
 * Invitation acceptance page served as HTML string.
 * Requires signed-in user with verified email matching invitation.email.
 */
export const ACCEPT_INVITATION_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Accept Invitation - MCP Server</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, sans-serif;
      background: #f5f5f5;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 20px;
    }
    .container {
      background: white;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      padding: 40px;
      max-width: 500px;
      width: 100%;
    }
    h1 { font-size: 24px; margin-bottom: 8px; color: #111; }
    p { color: #666; margin-bottom: 24px; }
    .info {
      background: #f9f9f9;
      border-radius: 6px;
      padding: 16px;
      margin: 20px 0;
    }
    .info dt {
      font-weight: 600;
      color: #333;
      margin-top: 12px;
    }
    .info dt:first-child { margin-top: 0; }
    .info dd {
      color: #666;
      margin-top: 4px;
    }
    .actions {
      display: flex;
      gap: 12px;
      margin-top: 24px;
    }
    button {
      flex: 1;
      padding: 12px;
      border-radius: 4px;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      border: none;
    }
    button:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .accept {
      background: #0066cc;
      color: white;
    }
    .accept:hover:not(:disabled) { background: #0052a3; }
    .cancel {
      background: #f5f5f5;
      color: #333;
    }
    .cancel:hover { background: #e5e5e5; }
    .error {
      background: #fff0f0;
      border: 1px solid #ffcccc;
      color: #cc0000;
      padding: 12px;
      border-radius: 4px;
      font-size: 14px;
      margin-bottom: 16px;
      display: none;
    }
    .success {
      background: #f0fff0;
      border: 1px solid #ccffcc;
      color: #006600;
      padding: 12px;
      border-radius: 4px;
      font-size: 14px;
      margin-bottom: 16px;
      display: none;
    }
    .loading {
      text-align: center;
      color: #666;
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>Accept Invitation</h1>
    <p id="description">Loading invitation details...</p>

    <div id="error" class="error"></div>
    <div id="success" class="success"></div>

    <div id="loading" class="loading">
      <p>Verifying invitation...</p>
    </div>

    <div id="invitationDetails" style="display: none;">
      <dl class="info">
        <dt>Organization</dt>
        <dd id="orgName">-</dd>
        <dt>Your Role</dt>
        <dd id="invitedRole">-</dd>
        <dt>Invited By</dt>
        <dd id="inviterName">-</dd>
      </dl>

      <div class="actions">
        <button type="button" class="cancel" onclick="window.location.href='/'">Cancel</button>
        <button type="button" class="accept" id="acceptBtn" onclick="acceptInvitation()">Accept Invitation</button>
      </div>
    </div>
  </div>

  <script>
    var invitationId = null;
    var invitationData = null;

    function showError(message) {
      var errorDiv = document.getElementById('error');
      errorDiv.textContent = message;
      errorDiv.style.display = 'block';
      document.getElementById('loading').style.display = 'none';
      document.getElementById('invitationDetails').style.display = 'none';
    }

    function showSuccess(message) {
      var successDiv = document.getElementById('success');
      successDiv.textContent = message;
      successDiv.style.display = 'block';
      document.getElementById('loading').style.display = 'none';
      document.getElementById('invitationDetails').style.display = 'none';
    }

    async function loadInvitation() {
      var params = new URLSearchParams(window.location.search);
      invitationId = params.get('id');

      if (!invitationId) {
        showError('No invitation ID provided in URL.');
        return;
      }

      try {
        var sessionResponse = await fetch('/api/auth/get-session', {
          credentials: 'include'
        });

        if (!sessionResponse.ok) {
          showError('You must be signed in to accept an invitation. Please sign in first.');
          setTimeout(function() {
            window.location.href = '/auth/login?callbackURL=' + encodeURIComponent(window.location.href);
          }, 2000);
          return;
        }

        var sessionData = await sessionResponse.json();
        var userEmail = sessionData.user?.email;
        var emailVerified = sessionData.user?.emailVerified;

        if (!userEmail) {
          showError('Could not determine your email address. Please sign in again.');
          return;
        }

        if (!emailVerified) {
          showError('Your email address must be verified before you can accept invitations. Please verify your email first.');
          return;
        }

        var invitationResponse = await fetch('/api/auth/invitation/get?id=' + encodeURIComponent(invitationId), {
          credentials: 'include'
        });

        if (!invitationResponse.ok) {
          showError('Could not load invitation. It may have been deleted or is invalid.');
          return;
        }

        invitationData = await invitationResponse.json();

        if (invitationData.email.toLowerCase() !== userEmail.toLowerCase()) {
          showError('This invitation was sent to ' + invitationData.email + ', but you are signed in as ' + userEmail + '. Please sign in with the invited email address.');
          return;
        }

        if (invitationData.status !== 'pending') {
          showError('This invitation has already been ' + invitationData.status + '.');
          return;
        }

        var expiresAt = new Date(invitationData.expiresAt);
        if (expiresAt < new Date()) {
          showError('This invitation expired on ' + expiresAt.toLocaleString() + '.');
          return;
        }

        document.getElementById('description').textContent = 'You have been invited to join an organization.';
        document.getElementById('orgName').textContent = invitationData.organizationName || invitationData.organizationId;
        document.getElementById('invitedRole').textContent = invitationData.role;
        document.getElementById('inviterName').textContent = invitationData.inviterName || 'Unknown';
        document.getElementById('loading').style.display = 'none';
        document.getElementById('invitationDetails').style.display = 'block';

      } catch (error) {
        showError('Error loading invitation: ' + error.message);
      }
    }

    async function acceptInvitation() {
      var acceptBtn = document.getElementById('acceptBtn');
      acceptBtn.disabled = true;
      acceptBtn.textContent = 'Accepting...';

      try {
        var response = await fetch('/api/auth/invitation/accept', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          credentials: 'include',
          body: JSON.stringify({
            invitationId: invitationId
          })
        });

        if (!response.ok) {
          var errorData = await response.json();
          showError(errorData.error || 'Failed to accept invitation.');
          acceptBtn.disabled = false;
          acceptBtn.textContent = 'Accept Invitation';
          return;
        }

        showSuccess('Invitation accepted! You are now a member of the organization. Redirecting...');
        setTimeout(function() {
          window.location.href = '/';
        }, 2000);

      } catch (error) {
        showError('Error accepting invitation: ' + error.message);
        acceptBtn.disabled = false;
        acceptBtn.textContent = 'Accept Invitation';
      }
    }

    loadInvitation();
  </script>
</body>
</html>`;
