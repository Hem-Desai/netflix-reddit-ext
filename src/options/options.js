/**
 * Options Page JavaScript
 * Handles saving/loading API credentials and testing connection
 */

document.addEventListener('DOMContentLoaded', initOptionsPage);

async function initOptionsPage() {
    // Load existing settings
    await loadSettings();

    // Set up event listeners
    document.getElementById('credentials-form').addEventListener('submit', handleSave);
    document.getElementById('test-btn').addEventListener('click', handleTestConnection);

    // Toggle password visibility
    document.querySelectorAll('.toggle-visibility').forEach(btn => {
        btn.addEventListener('click', toggleVisibility);
    });
}

/**
 * Load saved settings from storage
 */
async function loadSettings() {
    try {
        const result = await chrome.storage.local.get([
            'googleApiKey',
            'googleSearchEngineId',
            'googleDailyUsage',
            'googleUsageResetDate'
        ]);

        // Populate form fields
        if (result.googleApiKey) {
            document.getElementById('api-key').value = result.googleApiKey;
        }
        if (result.googleSearchEngineId) {
            document.getElementById('search-engine-id').value = result.googleSearchEngineId;
        }

        // Update usage stats
        const today = new Date().toDateString();
        let dailyUsage = result.googleDailyUsage || 0;

        // Reset if it's a new day
        if (result.googleUsageResetDate !== today) {
            dailyUsage = 0;
        }

        updateUsageStats(dailyUsage);
    } catch (error) {
        console.error('Error loading settings:', error);
        showStatus('Error loading settings', 'error');
    }
}

/**
 * Update usage statistics display
 */
function updateUsageStats(usage) {
    const remaining = Math.max(0, 100 - usage);
    document.getElementById('daily-usage').textContent = usage;
    document.getElementById('remaining-queries').textContent = remaining;

    // Color code based on usage
    const remainingEl = document.getElementById('remaining-queries');
    if (remaining <= 10) {
        remainingEl.classList.add('warning');
    } else {
        remainingEl.classList.remove('warning');
    }
}

/**
 * Handle form submission (save credentials)
 */
async function handleSave(event) {
    event.preventDefault();

    const apiKey = document.getElementById('api-key').value.trim();
    const searchEngineId = document.getElementById('search-engine-id').value.trim();

    if (!apiKey || !searchEngineId) {
        showStatus('Please fill in both fields', 'error');
        return;
    }

    try {
        await chrome.storage.local.set({
            googleApiKey: apiKey,
            googleSearchEngineId: searchEngineId
        });

        showStatus('Credentials saved successfully!', 'success');
    } catch (error) {
        console.error('Error saving credentials:', error);
        showStatus('Error saving credentials', 'error');
    }
}

/**
 * Handle test connection button
 */
async function handleTestConnection() {
    const apiKey = document.getElementById('api-key').value.trim();
    const searchEngineId = document.getElementById('search-engine-id').value.trim();

    if (!apiKey || !searchEngineId) {
        showStatus('Please enter credentials first', 'error');
        return;
    }

    showStatus('Testing connection...', 'info');

    try {
        const params = new URLSearchParams({
            key: apiKey,
            cx: searchEngineId,
            q: 'site:reddit.com test',
            num: '1'
        });

        const response = await fetch(
            `https://www.googleapis.com/customsearch/v1?${params.toString()}`
        );

        if (response.ok) {
            showStatus('Connection successful! API is working.', 'success');
        } else {
            const errorData = await response.json().catch(() => ({}));
            const errorMessage = errorData.error?.message || `HTTP ${response.status}`;
            showStatus(`Connection failed: ${errorMessage}`, 'error');
        }
    } catch (error) {
        showStatus(`Connection error: ${error.message}`, 'error');
    }
}

/**
 * Toggle password field visibility
 */
function toggleVisibility(event) {
    const targetId = event.currentTarget.dataset.target;
    const input = document.getElementById(targetId);
    const icon = event.currentTarget.querySelector('.icon');

    if (input.type === 'password') {
        input.type = 'text';
        icon.textContent = '🙈';
    } else {
        input.type = 'password';
        icon.textContent = '👁';
    }
}

/**
 * Show status message
 */
function showStatus(message, type = 'info') {
    const statusEl = document.getElementById('status-message');
    statusEl.textContent = message;
    statusEl.className = `status-message ${type}`;
    statusEl.classList.remove('hidden');

    // Auto-hide after 5 seconds for success/info
    if (type !== 'error') {
        setTimeout(() => {
            statusEl.classList.add('hidden');
        }, 5000);
    }
}
