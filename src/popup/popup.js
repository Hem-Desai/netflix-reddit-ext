/**
 * Popup Script - Main Logic
 * Handles UI updates, user interactions, and communication with service worker
 * 
 * NOTE: Using IIFE format for compatibility
 */

(function () {
    'use strict';

    // ============================================
    // CONSTANTS
    // ============================================

    const MESSAGE_TYPES = {
        SHOW_DETECTED: 'SHOW_DETECTED',
        REDDIT_RESULTS: 'REDDIT_RESULTS',
        STATUS_UPDATE: 'STATUS_UPDATE',
        ERROR_OCCURRED: 'ERROR_OCCURRED',
        REQUEST_CURRENT_DATA: 'REQUEST_CURRENT_DATA',
        REFRESH_SEARCH: 'REFRESH_SEARCH'
    };

    const EXTENSION_STATUS = {
        IDLE: 'idle',
        DETECTING: 'detecting',
        SEARCHING: 'searching',
        SUCCESS: 'success',
        ERROR: 'error',
        RATE_LIMITED: 'rate_limited',
        QUOTA_EXCEEDED: 'quota_exceeded',
        NEEDS_CONFIG: 'needs_config',
        NO_RESULTS: 'no_results'
    };

    // ============================================
    // UTILITY FUNCTIONS
    // ============================================

    function createMessage(type, payload = {}) {
        return {
            type,
            payload,
            timestamp: Date.now()
        };
    }

    function formatRelativeTime(timestamp) {
        const now = Date.now() / 1000;
        const diff = now - timestamp;

        const intervals = [
            { label: 'year', seconds: 31536000 },
            { label: 'month', seconds: 2592000 },
            { label: 'week', seconds: 604800 },
            { label: 'day', seconds: 86400 },
            { label: 'hour', seconds: 3600 },
            { label: 'minute', seconds: 60 }
        ];

        for (const interval of intervals) {
            const count = Math.floor(diff / interval.seconds);
            if (count >= 1) {
                return `${count} ${interval.label}${count > 1 ? 's' : ''} ago`;
            }
        }

        return 'Just now';
    }

    function formatNumber(num) {
        if (num === null || num === undefined) return '0';

        if (num >= 1000000) {
            return `${(num / 1000000).toFixed(1)}M`;
        }
        if (num >= 1000) {
            return `${(num / 1000).toFixed(1)}K`;
        }
        return num.toString();
    }

    function formatEpisodeForDisplay(showInfo) {
        if (!showInfo) return 'Unknown Content';

        if (showInfo.isMovie) {
            return showInfo.year
                ? `${showInfo.show} (${showInfo.year})`
                : showInfo.show;
        }

        const seasonEp = `S${String(showInfo.season).padStart(2, '0')}E${String(showInfo.episode).padStart(2, '0')}`;
        const title = showInfo.episodeTitle ? ` - ${showInfo.episodeTitle}` : '';

        return `${showInfo.show} ${seasonEp}${title}`;
    }

    function escapeHTML(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // ============================================
    // POPUP CONTROLLER
    // ============================================

    const popupController = {
        elements: {},
        currentData: null,

        async init() {
            console.log('[Popup] Initializing...');

            this.cacheElements();
            this.setupEventListeners();
            await this.loadCurrentData();
            this.setupMessageListener();

            console.log('[Popup] Initialization complete');
        },

        cacheElements() {
            this.elements = {
                // Sections
                showInfoSection: document.getElementById('showInfoSection'),
                loadingSection: document.getElementById('loadingSection'),
                errorSection: document.getElementById('errorSection'),
                noResultsSection: document.getElementById('noResultsSection'),
                resultsSection: document.getElementById('resultsSection'),
                notWatchingSection: document.getElementById('notWatchingSection'),

                // Show info
                showTitle: document.getElementById('showTitle'),
                episodeInfo: document.getElementById('episodeInfo'),
                statusBadge: document.getElementById('statusBadge'),
                statusText: document.getElementById('statusText'),

                // Results
                resultsCount: document.getElementById('resultsCount'),
                resultsPlural: document.getElementById('resultsPlural'),
                cacheIndicator: document.getElementById('cacheIndicator'),
                threadsList: document.getElementById('threadsList'),

                // Error
                errorMessage: document.getElementById('errorMessage'),
                retryBtn: document.getElementById('retryBtn'),

                // Actions
                refreshBtn: document.getElementById('refreshBtn'),
                manualSearchLink: document.getElementById('manualSearchLink'),

                // Footer
                rateLimitInfo: document.getElementById('rateLimitInfo')
            };
        },

        setupEventListeners() {
            this.elements.refreshBtn.addEventListener('click', () => {
                this.handleRefresh();
            });

            this.elements.retryBtn.addEventListener('click', () => {
                this.handleRefresh();
            });
        },

        setupMessageListener() {
            chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
                console.log('[Popup] Received message:', message.type);

                switch (message.type) {
                    case MESSAGE_TYPES.REDDIT_RESULTS:
                        this.handleRedditResults(message.payload);
                        break;

                    case MESSAGE_TYPES.STATUS_UPDATE:
                        this.updateStatus(message.payload.status);
                        break;

                    case MESSAGE_TYPES.ERROR_OCCURRED:
                        this.showError(message.payload.error);
                        break;
                }

                sendResponse({ received: true });
                return true;
            });
        },

        async loadCurrentData() {
            try {
                const response = await chrome.runtime.sendMessage(
                    createMessage(MESSAGE_TYPES.REQUEST_CURRENT_DATA)
                );

                if (response?.success) {
                    this.currentData = response.data;
                    this.updateUI(response.data);
                } else {
                    this.showNotWatchingState();
                }
            } catch (error) {
                console.error('[Popup] Failed to load current data:', error);
                this.showNotWatchingState();
            }
        },

        updateUI(data) {
            const { currentShow, redditThreads, status, cacheStats } = data;

            if (!currentShow) {
                this.showNotWatchingState();
                return;
            }

            this.updateShowInfo(currentShow);
            this.updateStatus(status);

            if (cacheStats) {
                this.updateRateLimitInfo(cacheStats);
            }

            if (status === EXTENSION_STATUS.SEARCHING) {
                this.showLoadingState();
            } else if (status === EXTENSION_STATUS.NEEDS_CONFIG) {
                this.showError('Google API not configured. Right-click extension icon → Options to set up.');
            } else if (status === EXTENSION_STATUS.QUOTA_EXCEEDED) {
                this.showError('Daily quota exceeded. Quota resets at midnight. Using Reddit fallback...');
            } else if (status === EXTENSION_STATUS.ERROR) {
                this.showError('An error occurred while searching.');
            } else if (!redditThreads || redditThreads.length === 0) {
                this.showNoResultsState(currentShow);
            } else {
                this.showResults(redditThreads, data.fromCache);
            }
        },

        updateShowInfo(showInfo) {
            if (showInfo.isMovie) {
                this.elements.showTitle.textContent = showInfo.show;
                this.elements.episodeInfo.textContent = showInfo.year ? `Movie (${showInfo.year})` : 'Movie';
            } else {
                this.elements.showTitle.textContent = showInfo.show;
                const seasonEp = `Season ${showInfo.season}, Episode ${showInfo.episode}`;
                const title = showInfo.episodeTitle ? ` • ${showInfo.episodeTitle}` : '';
                this.elements.episodeInfo.textContent = seasonEp + title;
            }

            const searchQuery = encodeURIComponent(formatEpisodeForDisplay(showInfo) + ' discussion');
            this.elements.manualSearchLink.href = `https://www.reddit.com/search?q=${searchQuery}`;
        },

        updateStatus(status) {
            const statusConfig = {
                [EXTENSION_STATUS.IDLE]: { class: 'status-idle', text: 'Waiting' },
                [EXTENSION_STATUS.DETECTING]: { class: 'status-searching', text: 'Detecting' },
                [EXTENSION_STATUS.SEARCHING]: { class: 'status-searching', text: 'Searching' },
                [EXTENSION_STATUS.SUCCESS]: { class: 'status-success', text: 'Found' },
                [EXTENSION_STATUS.NO_RESULTS]: { class: 'status-idle', text: 'No Results' },
                [EXTENSION_STATUS.ERROR]: { class: 'status-error', text: 'Error' },
                [EXTENSION_STATUS.RATE_LIMITED]: { class: 'status-error', text: 'Rate Limited' },
                [EXTENSION_STATUS.QUOTA_EXCEEDED]: { class: 'status-error', text: 'Quota Exceeded' },
                [EXTENSION_STATUS.NEEDS_CONFIG]: { class: 'status-error', text: 'Setup Required' }
            };

            const config = statusConfig[status] || statusConfig[EXTENSION_STATUS.IDLE];

            this.elements.statusBadge.className = 'status-badge ' + config.class;
            this.elements.statusText.textContent = config.text;
        },

        updateRateLimitInfo(stats) {
            const remaining = stats.rateLimitRemaining;
            const total = 10;

            if (remaining <= 3) {
                this.elements.rateLimitInfo.textContent = `${remaining}/${total} requests remaining`;
                this.elements.rateLimitInfo.style.color = 'var(--warning)';
            } else {
                this.elements.rateLimitInfo.textContent = '';
            }
        },

        showLoadingState() {
            this.hideAllSections();
            this.elements.showInfoSection.classList.remove('hidden');
            this.elements.loadingSection.classList.remove('hidden');
            this.elements.refreshBtn.classList.add('spinning');
        },

        showResults(threads, fromCache = false) {
            this.hideAllSections();
            this.elements.showInfoSection.classList.remove('hidden');
            this.elements.resultsSection.classList.remove('hidden');
            this.elements.refreshBtn.classList.remove('spinning');

            this.elements.resultsCount.textContent = threads.length;
            this.elements.resultsPlural.textContent = threads.length === 1 ? '' : 's';

            if (fromCache) {
                this.elements.cacheIndicator.classList.remove('hidden');
            } else {
                this.elements.cacheIndicator.classList.add('hidden');
            }

            this.renderThreads(threads);
        },

        renderThreads(threads) {
            this.elements.threadsList.innerHTML = '';

            threads.forEach((thread, index) => {
                const li = document.createElement('li');
                li.className = 'thread-item';
                li.style.opacity = '0';
                li.innerHTML = this.createThreadHTML(thread);

                this.elements.threadsList.appendChild(li);

                setTimeout(() => {
                    li.style.opacity = '1';
                }, 50 * index);
            });
        },

        createThreadHTML(thread) {
            const spoilerBadge = thread.isSpoiler
                ? '<span class="thread-spoiler-badge">Spoiler</span>'
                : '';

            // Check if we have valid metadata (Google CSE doesn't provide these)
            const hasValidScore = thread.score && thread.score > 0;
            const hasValidComments = thread.numComments && thread.numComments > 0;
            const hasValidTimestamp = thread.created && thread.created > 1000000; // Valid unix timestamp

            // Build meta items conditionally
            let metaItems = `
                <span class="thread-meta-item thread-subreddit">
                  <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14">
                    <circle cx="12" cy="12" r="10"/>
                    <circle cx="12" cy="8" r="2" fill="#fff"/>
                    <path d="M7 14c0-2.5 2.5-4.5 5-4.5s5 2 5 4.5" stroke="#fff" stroke-width="1.5" fill="none"/>
                  </svg>
                  r/${thread.subreddit || 'reddit'}
                </span>
            `;

            if (hasValidScore) {
                metaItems += `
                    <span class="thread-meta-item thread-score">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 19V5M5 12l7-7 7 7"/>
                      </svg>
                      ${formatNumber(thread.score)}
                    </span>
                `;
            }

            if (hasValidComments) {
                metaItems += `
                    <span class="thread-meta-item">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
                      </svg>
                      ${formatNumber(thread.numComments)}
                    </span>
                `;
            }

            if (hasValidTimestamp) {
                metaItems += `
                    <span class="thread-meta-item thread-time">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"/>
                        <polyline points="12 6 12 12 16 14"/>
                      </svg>
                      ${formatRelativeTime(thread.created)}
                    </span>
                `;
            }

            // Add snippet if available and no other metadata
            const snippetHTML = thread.snippet && !hasValidScore && !hasValidComments
                ? `<p class="thread-snippet">${escapeHTML(thread.snippet.substring(0, 100))}...</p>`
                : '';

            return `
        <a href="${thread.url}" target="_blank" class="thread-link" rel="noopener noreferrer">
          <div class="thread-header">
            <h4 class="thread-title">${escapeHTML(thread.title)}</h4>
            ${spoilerBadge}
          </div>
          ${snippetHTML}
          <div class="thread-meta">
            ${metaItems}
          </div>
        </a>
      `;
        },

        showNoResultsState(showInfo) {
            this.hideAllSections();
            this.elements.showInfoSection.classList.remove('hidden');
            this.elements.noResultsSection.classList.remove('hidden');
            this.elements.refreshBtn.classList.remove('spinning');

            if (showInfo) {
                const searchQuery = encodeURIComponent(formatEpisodeForDisplay(showInfo) + ' discussion');
                this.elements.manualSearchLink.href = `https://www.reddit.com/search?q=${searchQuery}`;
            }
        },

        showError(message) {
            this.hideAllSections();
            this.elements.showInfoSection.classList.remove('hidden');
            this.elements.errorSection.classList.remove('hidden');
            this.elements.refreshBtn.classList.remove('spinning');

            this.elements.errorMessage.textContent = message || 'Something went wrong. Please try again.';
            this.updateStatus(EXTENSION_STATUS.ERROR);
        },

        showNotWatchingState() {
            this.hideAllSections();
            this.elements.showInfoSection.classList.add('hidden');
            this.elements.notWatchingSection.classList.remove('hidden');
            this.elements.refreshBtn.classList.remove('spinning');
        },

        hideAllSections() {
            this.elements.loadingSection.classList.add('hidden');
            this.elements.errorSection.classList.add('hidden');
            this.elements.noResultsSection.classList.add('hidden');
            this.elements.resultsSection.classList.add('hidden');
            this.elements.notWatchingSection.classList.add('hidden');
        },

        async handleRefresh() {
            console.log('[Popup] Refresh clicked');

            this.showLoadingState();
            this.updateStatus(EXTENSION_STATUS.SEARCHING);

            try {
                const response = await chrome.runtime.sendMessage(
                    createMessage(MESSAGE_TYPES.REFRESH_SEARCH, { forceRefresh: true })
                );

                if (response?.success) {
                    console.log('[Popup] Refresh successful, waiting for results...');
                } else {
                    this.showError(response?.error || 'Failed to refresh');
                }
            } catch (error) {
                console.error('[Popup] Refresh error:', error);
                this.showError('Failed to refresh. Please try again.');
            }
        },

        handleRedditResults(payload) {
            const { showInfo, threads, fromCache } = payload;

            if (showInfo) {
                this.updateShowInfo(showInfo);
            }

            if (!threads || threads.length === 0) {
                this.showNoResultsState(showInfo);
                this.updateStatus(EXTENSION_STATUS.NO_RESULTS);
            } else {
                this.showResults(threads, fromCache);
                this.updateStatus(EXTENSION_STATUS.SUCCESS);
            }
        }
    };

    // Initialize
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => popupController.init());
    } else {
        popupController.init();
    }

})();
